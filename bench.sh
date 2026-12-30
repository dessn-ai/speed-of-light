#!/usr/bin/env bash
# Races every implementation of light to the Moon. Real time, real processes.
# Needs blood, clang and hyperfine. Rust, .NET and Python join in if installed.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p build results

metres=384400000
lanes=()
lane() { lanes+=(-n "$1" "$2"); }

clang -O3 upstream/c.c -o build/c
lane "c" "build/c $metres"

clang++ -O3 -std=c++17 upstream/c++.cpp -o build/c++
lane "c++" "build/c++ $metres"

if command -v dotnet >/dev/null; then
  mkdir -p build/csharp
  cp "upstream/c#.cs" build/csharp/Program.cs
  cat > build/csharp/light.csproj <<'XML'
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net10.0</TargetFramework>
    <ImplicitUsings>enable</ImplicitUsings>
  </PropertyGroup>
</Project>
XML
  dotnet build build/csharp -c Release -o build/csharp/out --nologo -v quiet >/dev/null
  lane "c#" "build/csharp/out/light $metres"
fi

if command -v rustc >/dev/null; then
  rustc -O upstream/c.rs -o build/rust
  lane "rust" "build/rust $metres"
fi

if command -v python3 >/dev/null; then
  clang -O3 -shared -fPIC upstream/c.c -o build/c.so
  lane "python" "python3 upstream/c.py $metres"
fi

blood build --release light.main -o build/blood
lane "blood" "build/blood moon"

hyperfine -N --warmup 1 --runs "${RUNS:-10}" \
  --export-json results/moon.json --export-markdown results/moon.md "${lanes[@]}"
