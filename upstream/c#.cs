// c#.cs: a semitone above c.
const double c = 299792458;
double cSharp = c * Math.Pow(2, 1.0 / 12);

Thread.Sleep(TimeSpan.FromSeconds(384400000 / cSharp));
