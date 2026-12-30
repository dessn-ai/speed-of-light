# c.py: pure Python. (It calls c.)
import ctypes, pathlib, sys, time

lib = ctypes.CDLL(pathlib.Path(__file__).parent.parent / "build" / "c.so")
c = ctypes.c_double.in_dll(lib, "c").value

time.sleep(float(sys.argv[1] if len(sys.argv) > 1 else 384400000) / c)
