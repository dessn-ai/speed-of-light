// c.c: the speed of light.
// Everything depends on this file. Do not touch.
#include <stdlib.h>
#include <time.h>

const double c = 299792458; // metres per second

int main(int argc, char **argv) {
    double seconds = (argc > 1 ? atof(argv[1]) : 384400000) / c;
    struct timespec flight = {(time_t)seconds, (long)((seconds - (time_t)seconds) * 1e9)};
    return nanosleep(&flight, NULL);
}
