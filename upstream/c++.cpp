// c++.cpp: like c, with one more.
#include <chrono>
#include <cstdlib>
#include <thread>

double c = 299792458;

int main(int argc, char **argv) {
    double metres = argc > 1 ? std::atof(argv[1]) : 384400000;
    // c++ is faster than c, but returns c first.
    std::this_thread::sleep_for(std::chrono::duration<double>(metres / c++));
}
