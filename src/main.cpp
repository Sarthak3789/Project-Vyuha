#include <iostream>
#include <vector>
#include <chrono>
#include <thread>
#include <random>
#include <cstring>
#include <arpa/inet.h>
#include <sys/socket.h>
#include <unistd.h>
#include <cmath>

// Packed attribute to minimize byte size and avoid padding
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

// Varanasi Ghats approximate bounding box: 25.2800 to 25.3200 N, 83.0000 to 83.0200 E
const float BASE_LAT = 25.3000f;
const float BASE_LON = 83.0100f;
const int NUM_NODES = 500;
const int TARGET_PORT = 8080;
const char* TARGET_IP = "127.0.0.1";

struct Node {
    uint32_t id;
    float lat;
    float lon;
    float target_lat;
    float target_lon;
    float density;
    float base_speed;
};

// Utility function to generate random floats
float random_float(float min, float max) {
    static std::random_device rd;
    static std::mt19937 gen(rd());
    std::uniform_real_distribution<float> dis(min, max);
    return dis(gen);
}

#include "streets.h"
#include <ctime>

// Calculate crowd density surge based on location and real-world time/day
float calculate_surge(float lat, float lon) {
    time_t t = time(NULL);
    struct tm *tm = localtime(&t);
    // MOCKING TIME: Forced to 6:00 PM (18:00) to test Ganga Aarti Crowd Crush
    int hour = 18; 
    int wday = tm->tm_wday; // 0=Sunday, 1=Monday...

    float multiplier = 1.0f;

    // GANGA AARTI SCENARIO: Godowlia Crossing (25.3096, 83.0056) to Dashashwamedh (25.3062, 83.0106)
    if (lat >= 25.305f && lat <= 25.311f && lon >= 83.004f && lon <= 83.012f) {
        if (hour == 18) {
            multiplier = 6.0f; // Massive stampede crush condition
        }
    } else if (lat > 25.35f) { // Sarnath
        if (hour >= 10 && hour <= 15) multiplier = 3.0f;
    } else if (lat < 25.29f) { // BHU
        if (hour >= 10 && hour <= 18) multiplier = 2.0f;
    }

    return multiplier;
}

// Assign a node to a perfectly traced OSRM street coordinate with a 10m jitter
void assign_to_road(float& lat, float& lon) {
    int node_idx = rand() % NUM_STREET_NODES;
    StreetNode sn = STREET_NODES[node_idx];
    lat = sn.lat + random_float(-0.0001f, 0.0001f);
    lon = sn.lon + random_float(-0.0001f, 0.0001f);
}

// Initialize the nodes strictly along physical streets
void initialize_nodes(std::vector<Node>& nodes) {
    for (int i = 0; i < NUM_NODES; ++i) {
        Node n;
        n.id = i + 1;
        
        assign_to_road(n.lat, n.lon);
        assign_to_road(n.target_lat, n.target_lon);
        
        float surge = calculate_surge(n.lat, n.lon);
        n.density = 4.0f * surge;
        n.base_speed = random_float(0.5f, 2.0f); // base flow speed
        nodes.push_back(n);
    }
}

// Update node density based on realistic time simulations
void update_nodes(std::vector<Node>& nodes) {
    for (auto& n : nodes) {
        float surge = calculate_surge(n.lat, n.lon);
        float target_density = 4.0f * surge;
        
        // Smoothly approach target density to prevent UI flashing
        if (n.density < target_density) n.density += random_float(0.05f, 0.2f);
        if (n.density > target_density) n.density -= random_float(0.05f, 0.2f);
        
        // Add minimal realistic jitter
        n.density += random_float(-0.2f, 0.2f);
        if (n.density < 0.0f) n.density = 0.0f;
        if (n.density > 25.0f) n.density = 25.0f;
        
        // Flow speed
        n.base_speed = random_float(0.5f, 2.0f); 
    }
}

// Get current Unix timestamp in milliseconds
uint64_t current_timestamp() {
    return std::chrono::duration_cast<std::chrono::milliseconds>(
        std::chrono::system_clock::now().time_since_epoch()
    ).count();
}

int main() {
    std::cout << "Starting Vyuha Edge Network Simulator..." << std::endl;
    std::cout << "Packet size optimized to: " << sizeof(TelemetryPacket) << " bytes." << std::endl;
    
    int sock = socket(AF_INET, SOCK_DGRAM, 0);
    if (sock < 0) {
        std::cerr << "Failed to create UDP socket!" << std::endl;
        return 1;
    }

    struct sockaddr_in server_addr;
    std::memset(&server_addr, 0, sizeof(server_addr));
    server_addr.sin_family = AF_INET;
    server_addr.sin_port = htons(TARGET_PORT);
    inet_pton(AF_INET, TARGET_IP, &server_addr.sin_addr);

    std::vector<Node> nodes;
    initialize_nodes(nodes);

    std::cout << "Initialized " << NUM_NODES << " edge nodes mapping Varanasi Ghats." << std::endl;
    std::cout << "Broadcasting telemetry to " << TARGET_IP << ":" << TARGET_PORT << " at 2Hz..." << std::endl;

    while (true) {
        update_nodes(nodes);
        uint64_t now = current_timestamp();

        for (const auto& n : nodes) {
            TelemetryPacket packet;
            packet.node_id = n.id;
            packet.latitude = n.lat;
            packet.longitude = n.lon;
            packet.density = n.density;
            packet.flow_speed = n.base_speed;
            packet.timestamp = now;

            // Broadcast UDP packet
            sendto(sock, &packet, sizeof(packet), 0,
                   (struct sockaddr*)&server_addr, sizeof(server_addr));
        }

        // 2Hz broadcast rate = 500ms sleep
        std::this_thread::sleep_for(std::chrono::milliseconds(500));
    }

    close(sock);
    return 0;
}
