# Packs site/ in one archive to send to the host: python -I scripts/pack-site.py ../ctrl-client-site.zip
import os, sys, zipfile
with zipfile.ZipFile(sys.argv[1], 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for d, _, names in os.walk('site'):
        for n in names:
            p = os.path.join(d, n)
            i = zipfile.ZipInfo.from_file(p, os.path.relpath(p, 'site').replace('\\', '/'))
            i.create_system, i.external_attr, i.compress_type = 3, 0o100644 << 16, zipfile.ZIP_DEFLATED
            z.writestr(i, open(p, 'rb').read())
print(os.path.getsize(sys.argv[1]))
