"""Renders the small chart in the LaTeX starter (latex/starter/figures/selectivity.png)
with plxviz, Parallax's chart library (https://github.com/parallx-ai/plxviz).

    uv run --with "viz @ git+https://github.com/parallx-ai/plxviz" python selectivity_figure.py

The numbers are the example data of probe_figure.py: the linear probe's
accuracy minus the shuffled-label control's, layer by layer.
"""
from pathlib import Path

import viz

probe = [52, 58, 69, 81, 88, 86, 79, 71, 66]
control = [50, 51, 50, 52, 51, 50, 52, 51, 50]
selectivity = {str(layer): p - c for layer, p, c in zip(range(0, 33, 4), probe, control)}

out = Path(__file__).resolve().parent.parent / "latex" / "starter" / "figures" / "selectivity.png"
viz.bars(selectivity, highlight="16", sort=False, unit="", ylabel="Probe minus control (points)", width=420,
         title="Selectivity peaks at layer 16", subtitle="Example data").save(out, scale=3)
print("wrote", out)
