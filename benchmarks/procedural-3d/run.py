#!/usr/bin/env python3
"""Request or replay a Tidal Observatory submission and retain reproducible receipts."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import resource
import shutil
import signal
import subprocess
import time
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
MIB = 1024 * 1024


def sha(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def write_json(path, obj):
    path.write_text(json.dumps(obj, indent=2, allow_nan=False) + '\n')


def ask(args):
    args.out.mkdir(parents=True)
    body = {'model': args.model, 'temperature': 0, 'max_tokens': 16000,
            'messages': [{'role': 'user', 'content': (HERE / 'prompt.md').read_text()}]}
    write_json(args.out / 'request.json', body)
    url = args.base_url.rstrip('/') + '/chat/completions'
    req = Request(url, json.dumps(body).encode(), {'Content-Type': 'application/json'})
    start = time.monotonic()
    with urlopen(req, timeout=600) as response:
        answer = json.load(response)
    write_json(args.out / 'response.json', answer)
    choice = answer['choices'][0]
    content = (choice['message'].get('content') or '').strip()
    write_json(args.out / 'generation.json', {
        'wall_seconds': time.monotonic() - start, 'finish_reason': choice.get('finish_reason'),
        'served_model': answer.get('model'), 'usage': answer.get('usage'),
        'prompt_sha256': sha(HERE / 'prompt.md'),
    })
    if not content or choice['finish_reason'] not in ('stop', 'eos'):
        raise SystemExit('No complete final submission; see raw response. No retry.')
    fenced = re.fullmatch(r'```(?:python|py)?\s*\n(.*?)\n```', content, re.DOTALL)
    (args.out / 'submission.py').write_text((fenced[1] if fenced else content) + '\n')


def sandbox(blender):
    cmd = ['bwrap', '--unshare-all', '--die-with-parent', '--new-session', '--cap-drop', 'ALL',
           '--clearenv', '--setenv', 'HOME', '/tmp', '--setenv', 'PATH', '/usr/bin',
           '--setenv', 'LC_ALL', 'C', '--setenv', 'TMPDIR', '/tmp',
           '--setenv', 'XDG_RUNTIME_DIR', '/tmp', '--setenv', 'LIBGL_ALWAYS_SOFTWARE', '1',
           '--ro-bind', '/usr', '/usr', '--proc', '/proc', '--dev', '/dev',
           '--size', str(128 * MIB), '--tmpfs', '/tmp', '--dir', '/input', '--chdir', '/tmp']
    for path in ('/lib', '/lib64', '/bin', '/sbin'):
        if os.path.islink(path):
            cmd += ['--symlink', os.readlink(path), path]
        elif os.path.isdir(path):
            cmd += ['--ro-bind', path, path]
    if blender.is_relative_to('/usr'):
        executable = str(blender)
    else:
        if blender.parent == Path.home() or blender.parent == Path('/'):
            raise SystemExit('Use Blender from an installation directory, not your home directory or /.')
        cmd += ['--ro-bind', str(blender.parent), '/blender']
        executable = '/blender/' + blender.name
    return cmd, [executable, '--background', '--factory-startup', '--disable-autoexec',
                 '--threads', '4', '--python-exit-code', '9']


def limits():
    resource.setrlimit(resource.RLIMIT_FSIZE, (192 * MIB, 192 * MIB))
    resource.setrlimit(resource.RLIMIT_AS, (16 * 1024 * MIB, 16 * 1024 * MIB))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


def execute(command, log, timeout, artifact=None):
    start = time.monotonic()
    with log.open('wb') as err, (artifact or Path(os.devnull)).open('wb') as out:
        proc = subprocess.Popen(command, stdout=out if artifact else err, stderr=err,
                                start_new_session=True, preexec_fn=limits)
        try:
            code = proc.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            os.killpg(proc.pid, signal.SIGKILL)
            proc.wait()
            return {'timeout': True, 'wall_seconds': time.monotonic() - start}
    return {'returncode': code, 'wall_seconds': time.monotonic() - start}


def score(args):
    blender = (args.blender if args.blender.is_file()
               else Path(shutil.which(str(args.blender)) or args.blender)).resolve(strict=True)
    if not shutil.which('bwrap'):
        raise SystemExit('bubblewrap is required; there is no unsandboxed fallback')
    command, bl = sandbox(blender)
    # Fail before scoring if Blender or bubblewrap cannot start on this host.
    version = subprocess.check_output(command + [bl[0], '--version'], text=True, timeout=20)
    if not version.startswith('Blender 5.2.'):
        raise SystemExit('Expected Blender 5.2.x, got: ' + version.splitlines()[0])
    cases = json.loads((HERE / 'cases.json').read_text())
    args.out.mkdir(parents=True)
    submission = args.out / 'submission.py'
    shutil.copyfile(args.submission, submission)
    summary = {'blender': version, 'blender_executable_sha256': sha(blender),
               'submission_sha256': sha(submission), 'renders_requested': not args.check_only,
               'spec_sha256': {name: sha(HERE / name) for name in
                               ('prompt.md', 'cases.json', 'README.md', 'run.py', 'grade.py')},
               'cases': {}}
    for name, case in cases.items():
        dest = args.out / name
        dest.mkdir()
        params = dest / 'params.json'
        write_json(params, case)
        common = command + ['--ro-bind', str(params.resolve()), '/input/params.json']
        scene = dest / 'scene.blend'
        # The candidate gets a bounded temporary output mount, not a host directory.
        # A fresh Blender invocation then opens only the exported scene, not the script.
        build_cmd = common + ['--size', str(192 * MIB), '--tmpfs', '/output',
                              '--ro-bind', str(submission.resolve()), '/input/submission.py',
                              '/bin/sh', '-ec', '"$@" >&2; test -f /output/scene.blend; '
                              'test ! -L /output/scene.blend; exec /usr/bin/cat /output/scene.blend',
                              'build', *bl, '--python', '/input/submission.py']
        item = {'build': execute(build_cmd, dest / 'build.log', 90, artifact=scene)}
        summary['cases'][name] = item
        if item['build'].get('returncode') != 0 or scene.stat().st_size == 0:
            item['status'] = 'build_failed'
            write_json(args.out / 'summary.json', summary)
            continue
        item['scene_sha256'] = sha(scene)
        grade_cmd = common + ['--ro-bind', str(scene.resolve()), '/input/scene.blend',
                              '--ro-bind', str(HERE / 'grade.py'), '/input/grade.py',
                              '--bind', str(dest.resolve()), '/output', *bl, '/input/scene.blend',
                              '--python', '/input/grade.py', '--', '/input/params.json', '/output',
                              'check' if args.check_only else 'render']
        item['grade'] = execute(grade_cmd, dest / 'grade.log', 300)
        geometry = dest / 'geometry.json'
        if geometry.is_file():
            item.update(json.loads(geometry.read_text()))
        if item['grade'].get('returncode') != 0 or not geometry.is_file():
            item['status'] = 'grader_error'
        else:
            item['status'] = 'pass' if all(x['pass'] for x in item['checks'].values()) else 'fail'
            item['renders'] = {img.stem: sha(img) for img in sorted(dest.glob('*.png'))}
            if not args.check_only and set(item['renders']) != {'beauty', 'reverse', 'overhead'}:
                item['status'] = 'missing_render'
        write_json(args.out / 'summary.json', summary)
    for name, item in summary['cases'].items():
        print(f'{name}: {item["status"]}', flush=True)
    if not all(x['status'] == 'pass' for x in summary['cases'].values()):
        return 1
    return 0


def main():
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest='mode', required=True)
    request = sub.add_parser('ask', help='make one OpenAI-compatible text-only request')
    request.add_argument('--base-url', required=True, help='endpoint including /v1, no credentials')
    request.add_argument('--model', required=True)
    request.add_argument('--out', type=Path, required=True, help='new output directory')
    run = sub.add_parser('score', help='test the same submission against both scene variants')
    run.add_argument('--submission', type=Path, required=True)
    run.add_argument('--out', type=Path, required=True, help='new output directory')
    run.add_argument('--blender', type=Path, default=Path('blender'), help='Blender 5.2 executable')
    run.add_argument('--check-only', action='store_true', help='geometry self-test, not a full benchmark')
    args = p.parse_args()
    return ask(args) if args.mode == 'ask' else score(args)


if __name__ == '__main__':
    raise SystemExit(main())
