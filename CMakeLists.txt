cmake_minimum_required(VERSION 3.10)
project(VyuhaEdgeSimulator VERSION 1.0)

# Target modern C++20 standard
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# Add warnings
set(CMAKE_CXX_FLAGS "${CMAKE_CXX_FLAGS} -Wall -Wextra -Wpedantic")

add_executable(edge_simulator src/main.cpp)
