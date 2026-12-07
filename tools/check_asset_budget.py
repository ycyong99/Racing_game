"""
Audit Stage 3 asset sizes (desktop vs mobile LOD tiers) and total repository asset footprint.
"""

import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, 'assets')


def folder_stats(sub):
    p = os.path.join(ASSETS, sub)
    if not os.path.isdir(p):
        return 0, 0, 0
    hi, lo, total = 0, 0, 0
    for f in sorted(os.listdir(p)):
        fp = os.path.join(p, f)
        if not os.path.isfile(fp):
            continue
        sz = os.path.getsize(fp)
        total += sz
        name_no_ext = os.path.splitext(f)[0]
        if name_no_ext.endswith('_lo') or name_no_ext.endswith('_1k'):
            lo += sz
        else:
            hi += sz
    return hi, lo, total


def main():
    grand = 0
    print(f"{'Category':14s} | {'Desktop (hi)':>14s} | {'Phone (lo)':>14s} | {'Total on disk':>14s}")
    print("-" * 66)
    for sub in ('hdri', 'cars', 'textures', 'scenery'):
        hi, lo, tot = folder_stats(sub)
        grand += tot
        print(f"{sub:14s} | {hi/1048576:11.2f} MB | {lo/1048576:11.2f} MB | {tot/1048576:11.2f} MB")
    print("-" * 66)
    t_hi, t_lo, t_tot = folder_stats('textures')
    s_hi, s_lo, s_tot = folder_stats('scenery')
    print(f"Stage 3 added  | {(t_hi+s_hi)/1048576:11.2f} MB | {(t_lo+s_lo)/1048576:11.2f} MB | {(t_tot+s_tot)/1048576:11.2f} MB")
    print(f"All assets/    | {'':>14s} | {'':>14s} | {grand/1048576:11.2f} MB")


if __name__ == '__main__':
    main()
