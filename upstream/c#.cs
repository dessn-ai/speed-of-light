// c#.cs: a semitone above c.
const double c = 299792458;
double cSharp = c * Math.Pow(2, 1.0 / 12);

double metres = args.Length > 0 ? double.Parse(args[0]) : 384400000;
Thread.Sleep(TimeSpan.FromSeconds(metres / cSharp));
