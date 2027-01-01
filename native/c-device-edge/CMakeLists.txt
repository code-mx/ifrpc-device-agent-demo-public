cmake_minimum_required(VERSION 3.16)
project(ifrpc_device_native_c LANGUAGES C CXX)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

set(IFRPC_C_ROOT "D:/_work/ifrpc-c" CACHE PATH "Path to ifrpc-c repository")

set(IFRPC_BUILD_EXAMPLES OFF CACHE BOOL "Disable ifrpc-c examples for demo embedding" FORCE)
set(IFRPC_BUILD_TESTS OFF CACHE BOOL "Disable ifrpc-c tests for demo embedding" FORCE)
set(IFRPC_BUILD_SHARED OFF CACHE BOOL "Disable shared ifrpc-c library for demo embedding" FORCE)
set(IFRPC_BUILD_STATIC ON CACHE BOOL "Enable static ifrpc-c library for demo embedding" FORCE)
set(IFRPC_ENABLE_MULTI_PROTOCOL ON CACHE BOOL "Enable ifrpc-c core dispatcher/MCP sources" FORCE)

if(NOT TARGET ifrpc_static)
  add_subdirectory("${IFRPC_C_ROOT}" "${CMAKE_BINARY_DIR}/ifrpc-c")
endif()

add_executable(ifrpc_c_device_edge
  src/main.c
  src/c_demo_model.c
  src/c_demo_ifrpc_services.c
)
target_link_libraries(ifrpc_c_device_edge PRIVATE ifrpc_static)

if(WIN32)
  target_link_libraries(ifrpc_c_device_edge PRIVATE ws2_32)
endif()

if(MSVC)
  target_compile_options(ifrpc_c_device_edge PRIVATE /utf-8)
endif()
