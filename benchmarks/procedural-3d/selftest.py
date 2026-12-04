"""Calibrate the real scoring path with a reference and contradictory controls."""
import argparse
import json
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent


def require(condition, reason):
    if not condition:
        raise AssertionError(reason)


def test(blender, root):
    ref = (HERE / 'reference.py').read_text()
    specs = {
        'positive': set(),
        'wide_deck': {'deck'},
        'bow_tie': {'deck'},
        'uniform_parameter': {'beacons', 'motion'},
        'no_camera': set(),
    }
    for name, expected_fail in specs.items():
        script = root / f'{name}.py'
        script.write_text(f'CALIBRATION_PROBE = {name!r}\n' + ref)
        out = root / name
        cmd = [sys.executable, str(HERE / 'run.py'), 'score', '--blender', blender,
               '--submission', str(script), '--out', str(out)]
        rendered = name in ('positive', 'no_camera')
        if not rendered:
            cmd.append('--check-only')
        status = 'missing_render' if name == 'no_camera' else 'fail' if expected_fail else 'pass'
        rc = subprocess.run(cmd, check=False).returncode
        require(rc == (0 if status == 'pass' else 1), (name, status, rc))
        cases = json.loads((out / 'summary.json').read_text())['cases']
        require(set(cases) == {'lagoon', 'spring_tide'}, f'{name}: missing case')
        for case, result in cases.items():
            where = f'{name}/{case}'
            require(result['status'] == status, (where, result))
            require(set(result['checks']) == {'deck', 'beacons', 'motion'}, (where, result))
            fails = {k for k, v in result['checks'].items() if not v['pass']}
            require(fails == expected_fail, (where, result))
            if rendered:
                expected = {'overhead': (720, 480), 'reverse': (720, 480)}
                if name == 'positive':
                    expected['beauty'] = (960, 640)
                require(set(result['renders']) == set(expected), (where, result))
                require(set(result['render_errors']) == ({'beauty'} if name == 'no_camera' else set()),
                        (where, result))
                for view, size in expected.items():
                    with (out / case / f'{view}.png').open('rb') as f:
                        header = f.read(24)
                    require(header.startswith(b'\x89PNG\r\n\x1a\n') and
                            struct.unpack('>II', header[16:24]) == size, (where, view, header))
        print(f'{name}: matched on both cases', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--blender', default='blender')
    parser.add_argument('--out', type=Path, help='new directory to retain evidence')
    args = parser.parse_args()
    if args.out:
        args.out.mkdir(parents=True)
        test(args.blender, args.out)
    else:
        with tempfile.TemporaryDirectory(prefix='tidal-calibration-') as root:
            test(args.blender, Path(root))


if __name__ == '__main__':
    main()
