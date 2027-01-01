cmake_minimum_required(VERSION 3.16)
project(ifrpc_device_native_cpp LANGUAGES C CXX)

set(CMAKE_C_STANDARD 99)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

set(IFRPC_ROOT "D:/_work/ifrpc" CACHE PATH "Path to ifrpc C++ repository")

if(NOT TARGET ifval)
  add_subdirectory("${IFRPC_ROOT}/src/ifval" "${CMAKE_BINARY_DIR}/ifrpc-ifval")
endif()
if(NOT TARGET ifrpc_core)
  add_subdirectory("${IFRPC_ROOT}/src/ifrpc_core" "${CMAKE_BINARY_DIR}/ifrpc-core")
endif()
if(NOT TARGET ifrpc_http)
  add_subdirectory("${IFRPC_ROOT}/src/http" "${CMAKE_BINARY_DIR}/ifrpc-http")
endif()

add_executable(ifrpc_device_system
  src/main.cpp
  src/demo_model.cpp
  src/demo_ifrpc_services.cpp
)
target_link_libraries(ifrpc_device_system PRIVATE ifrpc_core ifval ifrpc_http)
if(WIN32)
  target_link_libraries(ifrpc_device_system PRIVATE ws2_32)
endif()

if(MSVC)
  target_compile_options(ifrpc_device_system PRIVATE /utf-8)
endif()
