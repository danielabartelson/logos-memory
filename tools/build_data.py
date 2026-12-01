#!/usr/bin/env python3
"""Turn an official USFM download into data/<id>.json for Logos Memory. Text comes only from the files, never typed or generated.
Usage: python3 tools/build_data.py web path/to/engwebp_usfm
       python3 tools/build_data.py bsb path/to/engbsb_usfm"""
import sys,re,json,glob,os
CODES="GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV".split()
HERE=os.path.dirname(os.path.abspath(__file__))
NAMES=[s.split(":")[0] for s in open(os.path.join(HERE,"..","app.js")).read().split("BOOKS=\x27")[1].split("\x27")[0].split(",")]
assert len(NAMES)==66
def clean(t):
    t=re.sub(r"\\f .*?\\f\*|\\x .*?\\x\*","",t); t=re.sub(r"\\\+?w ([^|\\]*)\|[^\\]*\\\+?w\*",r"\1",t)
    return re.sub(r"\s+"," ",re.sub(r"\\[a-z0-9+]+\*?","",t)).strip()
if __name__=="__main__":
    tid,folder=sys.argv[1],sys.argv[2]; out={}
    for f in sorted(glob.glob(folder+"/*.usfm")+glob.glob(folder+"/*.sfm")):
        txt=open(f,encoding="utf-8").read(); m=re.search(r"\\id (\w{3})",txt)
        if not m or m.group(1) not in CODES: continue
        ch=0; v=None; d={}
        for line in txt.splitlines():
            if line.startswith("\\c "): ch=int(line.split()[1]); d[str(ch)]={}; v=None
            elif ch and line.startswith("\\v "):
                p=line.split(None,2); v=re.match(r"\d+",p[1]).group(); d[str(ch)][v]=clean(p[2] if len(p)>2 else "")
            elif ch and v and line.startswith("\\") and not re.match(r"\\(s|r|d|ms|mr|b|id|h|toc|mt)\d?\b",line): d[str(ch)][v]=(d[str(ch)][v]+" "+clean(line)).strip()
        out[NAMES[CODES.index(m.group(1))]]=d
    assert len(out)==66,"Expected 66 books, found %d (use the Protestant edition)"%len(out)
    json.dump(out,open(os.path.join(HERE,"..","data",tid+".json"),"w",encoding="utf-8"),ensure_ascii=False,separators=(",",":"))
    print("Wrote data/%s.json: %d books, %d verses"%(tid,len(out),sum(len(c) for b in out.values() for c in b.values())))
