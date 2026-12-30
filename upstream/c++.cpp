// c++.cpp: like c, with one more.
#include <chrono>
#include <thread>

double c = 299792458;

int main() {
    // c++ is faster than c, but returns c first.
    std::this_thread::sleep_for(std::chrono::duration<double>(384400000 / c++));
}
