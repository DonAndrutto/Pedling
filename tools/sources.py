"""Locate the printed volumes of the Pedling Choekhor digital edition."""
from pathlib import Path
import re


def numbered_volumes(directory: Path) -> dict[int, Path]:
    volumes = {}
    for path in sorted(directory.glob("[0-9]*.pdf")):
        name = path.name.casefold()
        if name == "1_wam 2023.pdf" or "reviewing" in name:
            continue
        number = int(re.match(r"\d+", name).group())
        if number in volumes:
            raise ValueError(f"Volume {number} has two masters: {volumes[number]} and {path}")
        volumes[number] = path
    if set(volumes) != set(range(1, 33)):
        raise ValueError(f"Expected volumes 1 through 32 in {directory}. Found {sorted(volumes)}")
    return dict(sorted(volumes.items()))
