"""BiRefNet's layers cut into pieces on the processor (ai/matting.py, _all_cores) give the same numbers as whole.

    backend\\.venv\\Scripts\\python.exe -I backend\\tests\\matting_test.py

Small layers with random weights, no model files. Exit code 1 if any check failed.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import torch  # noqa: E402

from ai import matting  # noqa: E402

failed = 0


def check(name: str, ok: bool, detail: str = "") -> None:
    global failed
    failed += not ok
    print(("ok    " if ok else "FAIL  ") + name + (f"  ({detail})" if detail else ""))


class WindowAttention(torch.nn.Module):  # the shape of BiRefNet's: (windows, tokens, channels) and a mask per window
    def __init__(self, c: int) -> None:
        super().__init__()
        self.qkv = torch.nn.Linear(c, 3 * c)

    def forward(self, x, mask=None):
        q, k, v = self.qkv(x).chunk(3, dim=-1)
        a = q @ k.transpose(-2, -1)
        if mask is not None:
            a = a + mask
        return a.softmax(-1) @ v


torch.manual_seed(0)
matting.PIECES, matting._MIN_WORK = 5, 1.0  # always in pieces, also for small layers
convs = [torch.nn.Conv2d(8, 16, 3, padding=1), torch.nn.Conv2d(8, 16, 1), torch.nn.Conv2d(8, 16, 7, padding=3),
         torch.nn.Conv2d(8, 16, 4, stride=4), torch.nn.Conv2d(8, 16, 3, stride=2, padding=1, dilation=2, bias=False)]
net = torch.nn.ModuleList(convs + [torch.nn.Linear(8, 16), WindowAttention(8)])
x = torch.randn(1, 8, 37, 29)
t = torch.randn(2, 49, 8)
win, mask = torch.randn(12, 49, 8), torch.randn(12, 49, 49)
with torch.inference_mode():
    whole = [c(x) for c in convs] + [net[5](t), net[6](win, mask), net[6](win)]
matting._all_cores(net)
check("every convolution, linear layer and window attention is cut", all(hasattr(m, "_ccc_forward") for m in net))
with torch.inference_mode():
    cut = [c(x) for c in convs] + [net[5](t), net[6](win, mask), net[6](win)]
names = ["conv 3x3", "conv 1x1", "conv 7x7", "conv 4x4 stride 4", "conv stride 2 dilation 2", "linear", "attention with mask",
         "attention"]
for n, a, b in zip(names, whole, cut):
    check(f"{n}: same shape and numbers", a.shape == b.shape and torch.allclose(a, b, atol=1e-5), f"{tuple(b.shape)}")

# deformable convolution in bands of rows, against the plain one whole
inp, w, b = torch.randn(1, 6, 20, 17), torch.randn(5, 6, 3, 3), torch.randn(5)
off, msk = torch.randn(1, 18, 20, 17) * 2, torch.rand(1, 9, 20, 17)
banded = matting._deform_in_bands(lambda *a, **k: (_ for _ in ()).throw(AssertionError("not cut")))
plain = matting.deform_conv2d_torch(inp, off, w, b, padding=(1, 1), mask=msk)
check("deformable convolution in bands: same numbers",
      torch.allclose(plain, banded(inp, off, w, b, padding=(1, 1), mask=msk), atol=1e-5))

# with autograd on (the caller's mode reaches the pieces) and a piece within a piece
y = convs[0](x.clone().requires_grad_())
check("autograd follows the pieces", y.requires_grad)
big = torch.nn.Linear(64, 512)
matting._all_cores(big)
rows = torch.randn(4, 2000, 64)
with torch.no_grad():
    whole, cut = big._ccc_forward(rows), big(rows)
check("a big linear layer, cut: the same numbers to the bit", torch.equal(whole, cut))
check("and with autograd on it is done whole, and has its gradient", big(rows).requires_grad)
check("a piece within a piece is done in place", matting._side_by_side([lambda: matting._side_by_side([lambda: 1, lambda: 2])]) == [[1, 2]])

print("all passed" if not failed else f"{failed} FAILED")
sys.exit(1 if failed else 0)
