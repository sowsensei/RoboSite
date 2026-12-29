#!/usr/bin/env python3
"""Read-only production checks. The admin code file is never printed."""
import http.cookiejar
import json
import sys
import urllib.request
from pathlib import Path

base = 'https://robo.markovo-school.ru'
code = Path(sys.argv[1]).read_text(encoding='utf-8').strip().split()[-1]
client = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
with client.open(base + '/api/courses/wordcraft', timeout=15) as response:
    course = json.load(response)
    if course['student'] or sum(len(group['items']) for group in course['groups']) != 20:
        raise SystemExit('unexpected public WordCraft catalog')
with client.open(base + '/lessons/wordcraft/', timeout=15) as response:
    if b'data-course="wordcraft"' not in response.read():
        raise SystemExit('WordCraft is unavailable to guests')
request = urllib.request.Request(base + '/api/login',
    data=json.dumps({'code': code, 'admin': True}).encode(),
    headers={'Content-Type': 'application/json', 'Origin': base}, method='POST')
with client.open(request, timeout=15) as response:
    if response.status != 200: raise SystemExit('admin login failed')
with client.open(base + '/api/session', timeout=15) as response:
    if json.load(response).get('role') != 'admin': raise SystemExit('wrong session role')
for path in ('/api/admin/users', '/lessons/solidcraft/box.html', '/lessons/solidcraft/assets/box.sc',
             '/api/courses/photocraft', '/lessons/photocraft/', '/lessons/photocraft/assets/robby.pcraft'):
    with client.open(base + path, timeout=15) as response:
        if response.status != 200: raise SystemExit(f'{path}: {response.status}')
        print(f'{path}: OK')
print('admin session: OK')
