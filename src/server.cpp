#define ASIO_STANDALONE
#include "asio.hpp"
#include "crow_all.h"
#include <iostream>
#include <vector>
#include <thread>
#include <atomic>
#include <mutex>
#include <unordered_set>
#include <map>
#include <chrono>

#define ENABLE_SUPABASE
#ifdef ENABLE_SUPABASE
#include <pqxx/pqxx>
#endif

#pragma pack(push, 1)
struct TelemetryPacket {
    uint32_t node_id;
    float latitude;
    float longitude;
    float density;
    float flow_speed;
    uint64_t timestamp;
};
#pragma pack(pop)

template <typename T, size_t Size>
class LockFreeQueue {
    std::atomic<size_t> head_{0};
    std::atomic<size_t> tail_{0};
    T buffer_[Size];
public:
    bool push(const T& item) {
        size_t current_tail = tail_.load(std::memory_order_relaxed);
        size_t next_tail = (current_tail + 1) % Size;
        if (next_tail == head_.load(std::memory_order_acquire)) return false;
        buffer_[current_tail] = item;
        tail_.store(next_tail, std::memory_order_release);
        return true;
    }

    bool pop(T& item) {
        size_t current_head = head_.load(std::memory_order_relaxed);
        if (current_head == tail_.load(std::memory_order_acquire)) return false;
        item = buffer_[current_head];
        head_.store((current_head + 1) % Size, std::memory_order_release);
        return true;
    }
};

LockFreeQueue<TelemetryPacket, 100000> packet_queue;
LockFreeQueue<TelemetryPacket, 100000> db_queue; // Queue for historical batching

std::mutex clients_mtx;
std::unordered_set<crow::websocket::connection*> clients;

struct NodeData {
    float density_sum = 0.0f;
    int count = 0;
    float avg_density = 0.0f;
    float lat = 0.0f;
    float lon = 0.0f;
};
std::map<uint32_t, NodeData> node_stats;

// Local PostGIS connection string
const std::string SUPABASE_CONN_STR = "postgresql://localhost/vyuha";

void udp_listener() {
    try {
        asio::io_context io_context;
        asio::ip::udp::socket socket(io_context, asio::ip::udp::endpoint(asio::ip::udp::v4(), 8080));
        std::cout << "UDP Ingestion Server started on port 8080 (Zero-Allocation Mode)" << std::endl;
        
        while (true) {
            TelemetryPacket packet;
            asio::ip::udp::endpoint sender_endpoint;
            std::error_code ec;
            size_t len = socket.receive_from(asio::buffer(&packet, sizeof(packet)), sender_endpoint, 0, ec);
            
            if (!ec && len == sizeof(TelemetryPacket)) {
                packet_queue.push(packet);
            }
        }
    } catch (std::exception& e) {
        std::cerr << "UDP Listener Error: " << e.what() << std::endl;
    }
}

void worker_thread() {
    std::cout << "Real-time worker thread processing packets..." << std::endl;
    while (true) {
        TelemetryPacket packet;
        int batch = 0;
        
        while (packet_queue.pop(packet) && batch < 1000) {
            auto& stats = node_stats[packet.node_id];
            stats.density_sum += packet.density;
            stats.count++;
            stats.lat = packet.latitude;
            stats.lon = packet.longitude;
            batch++;
            
            // Push to DB queue for historical storage
            db_queue.push(packet);
        }
        
        if (batch > 0) {
            std::vector<crow::json::wvalue> updates;
            updates.reserve(node_stats.size());

            for (auto& pair : node_stats) {
                uint32_t id = pair.first;
                auto& stats = pair.second;
                if (stats.count > 0) {
                    stats.avg_density = stats.density_sum / stats.count;
                    crow::json::wvalue node_json;
                    node_json["id"] = id;
                    node_json["lat"] = stats.lat;
                    node_json["lon"] = stats.lon;
                    node_json["avg_density"] = stats.avg_density;
                    updates.push_back(std::move(node_json));
                    
                    stats.density_sum = 0.0f;
                    stats.count = 0;
                }
            }

            if (!updates.empty()) {
                crow::json::wvalue payload;
                payload["type"] = "telemetry_update";
                payload["nodes"] = std::move(updates);
                std::string payload_str = payload.dump();

                std::lock_guard<std::mutex> lock(clients_mtx);
                for (auto* client : clients) {
                    client->send_text(payload_str);
                }
            }
        } else {
            std::this_thread::sleep_for(std::chrono::milliseconds(10));
        }
    }
}

void db_worker_thread() {
    std::cout << "DB worker thread initialized. Awaiting 5-second batch intervals." << std::endl;
#ifdef ENABLE_SUPABASE
    try {
        pqxx::connection conn(SUPABASE_CONN_STR);
        std::cout << "Connected to Supabase PostGIS!" << std::endl;
        
        while (true) {
            std::this_thread::sleep_for(std::chrono::seconds(5));
            
            std::vector<TelemetryPacket> batch;
            TelemetryPacket packet;
            while (db_queue.pop(packet)) {
                batch.push_back(packet);
            }
            
            if (!batch.empty() && conn.is_open()) {
                pqxx::work W(conn);
                // Batch insert using stream_to for ultra-fast ingestion
                auto stream = pqxx::stream_to::table(W, {"telemetry_history"}, {"node_id", "density", "flow_speed", "location"});
                
                for (const auto& p : batch) {
                    // Create WKT (Well-Known Text) for PostGIS Geometry Point
                    std::string geom = "SRID=4326;POINT(" + std::to_string(p.longitude) + " " + std::to_string(p.latitude) + ")";
                    stream << std::make_tuple(p.node_id, p.density, p.flow_speed, geom);
                }
                stream.complete();
                W.commit();
                std::cout << "Batched " << batch.size() << " telemetry points to Supabase." << std::endl;
            }
        }
    } catch (std::exception& e) {
        std::cerr << "Supabase Connection/Insertion Error: " << e.what() << std::endl;
    }
#else
    std::cout << "Supabase DB integration disabled. Define ENABLE_SUPABASE to run." << std::endl;
    while(true) {
        std::this_thread::sleep_for(std::chrono::seconds(5));
        TelemetryPacket packet;
        int count = 0;
        while (db_queue.pop(packet)) count++;
        if (count > 0) std::cout << "[Dry Run] Would have batched " << count << " telemetry points to Supabase." << std::endl;
    }
#endif
}

int main() {
    std::thread listener(udp_listener);
    std::thread worker(worker_thread);
    std::thread db_worker(db_worker_thread);

    crow::SimpleApp app;

    CROW_WEBSOCKET_ROUTE(app, "/ws")
      .onopen([&](crow::websocket::connection& conn) {
          std::lock_guard<std::mutex> lock(clients_mtx);
          clients.insert(&conn);
      })
      .onclose([&](crow::websocket::connection& conn, const std::string& reason) {
          std::lock_guard<std::mutex> lock(clients_mtx);
          clients.erase(&conn);
      })
      .onmessage([&](crow::websocket::connection& /*conn*/, const std::string& data, bool is_binary) {
      });

    app.loglevel(crow::LogLevel::Warning);
    app.port(9000).multithreaded().run();

    listener.join();
    worker.join();
    db_worker.join();
    return 0;
}
