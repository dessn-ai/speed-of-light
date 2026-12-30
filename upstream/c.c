// c.c: the speed of light.
// Everything depends on this file. Do not touch.
#include <time.h>

const double c = 299792458; // metres per second

int main(void) {
    double moon = 384400000 / c;
    struct timespec flight = {(time_t)moon, (long)((moon - (time_t)moon) * 1e9)};
    return nanosleep(&flight, NULL);
}
