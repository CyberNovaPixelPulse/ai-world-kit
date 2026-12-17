"""AI-assisted local entry point for AI World Kit. No game writes."""
import argparse
import datetime
import json
import os
import sys
from pathlib import Path
import subprocess as sp

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('mode', choices=['full','auto'])
parser.add_argument('files', nargs='*', type=Path)
args = parser.parse_args()
files = [f.resolve(strict=True) for f in args.files]
plans=[f for f in files if f.name.endswith('.plan.json')]
if len(files)!=len(plans):
    parser.error('Expected *.plan.json')
from pipeline import main
sys.exit(main(plans,force=args.mode=='full'))
