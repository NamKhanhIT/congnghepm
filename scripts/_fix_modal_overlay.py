# -*- coding: utf-8 -*-
import io
targets = [
    'frontend/components/InviteMemberModal.jsx',
    'frontend/app/khong-gian/[workspaceId]/page.jsx',
]
for p in targets:
    s = io.open(p, encoding='utf-8').read()
    s = s.replace('<div className="ov" onClick={onClose}>', '<div className="ov center" onClick={onClose}>')
    io.open(p, 'w', encoding='utf-8').write(s)
print('ok')
