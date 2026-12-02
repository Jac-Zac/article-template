"""Renders the two panels of the subfigure example in the LaTeX starter
(latex/starter/figures/selectivity-small.png and selectivity-large.png) with
plxviz, Parallax's chart library (https://github.com/parallx-ai/plxviz).

    uv run --with "viz @ git+https://github.com/parallx-ai/plxviz" python panels_figure.py

The numbers are example data, matching the best layers of the two models in
the starter's larger table: Example S peaks at layer 8, Example L at layer 40.
Both panels share a size and a scale, so that they compare side by side.
"""
from pathlib import Path

import viz

figures = Path(__file__).resolve().parent.parent / "latex" / "starter" / "figures"
panels = {
    "selectivity-small.png": ("Example S peaks at layer 8", "8",
                              dict(zip(map(str, range(0, 17, 2)), [2, 5, 11, 18, 24, 21, 16, 12, 9]))),
    "selectivity-large.png": ("Example L peaks at layer 40", "40",
                              dict(zip(map(str, range(0, 81, 10)), [2, 9, 21, 33, 41, 38, 31, 24, 18]))),
}
for name, (title, best, selectivity) in panels.items():
    viz.bars(selectivity, highlight=best, sort=False, unit="", domain=(0, 45), ylabel="Probe minus control (points)",
             width=420, title=title, subtitle="Example data").save(figures / name, scale=3)
    print("wrote", figures / name)
