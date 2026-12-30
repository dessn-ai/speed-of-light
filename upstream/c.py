# c.py: pure Python. (It calls c.)
import ctypes, pathlib, time

lib = ctypes.CDLL(str(pathlib.Path(__file__).parent.parent / "build" / "c.so"))
c = ctypes.c_double.in_dll(lib, "c").value

time.sleep(384400000 / c)
