"""Makes sample.pdf and sample.docx, the made-up files that scripts/test-pdf.sh reads.
Only needed to change them. Needs Pillow and the DejaVu fonts: python3 pdf/test/make.py"""
import io
import zipfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).parent
FONT = ImageFont.truetype('DejaVuSans.ttf', 40)


def scan(lines, sideways=False):
    """A page as a picture, at 150 dots per inch."""
    page = Image.new('L', (1240, 1754), 255)
    for i, line in enumerate(lines):
        ImageDraw.Draw(page).text((120, 160 + i * 80), line, font=FONT, fill=0)
    return page.rotate(90, expand=True) if sideways else page


def photo():
    """A picture with no words in it."""
    page = Image.new('L', (1240, 1754), 255)
    ImageDraw.Draw(page).ellipse((300, 500, 940, 1140), fill=120)
    return page


# Each page is its typed text, and its picture. Text on top of a picture is hidden, as in old scans.
PAGES = [
    (['Agreement for the garden room', 'The rent is 450 pounds, due on the first day of each month.'], None),
    ([], scan(['Keys and access', 'The spare key is kept by the neighbour', 'in the blue house next door.', 'Please return it on the same day.'])),
    (['Tbe dep0sjt js njne bundned pcunds', 'amd js netunmed vvithjn tem dags'], scan(['Deposit', 'The deposit is nine hundred pounds', 'and is returned within ten days', 'of the end of the agreement.'])),
    ([], scan(['Heating and hot water', 'The boiler is serviced every October', 'by an engineer from the village.', 'Call them if the radiators stay cold.', 'The thermostat is in the hallway', 'and should be left at eighteen degrees.'], sideways=True)),
    ([], photo()),
]


def pdf():
    objects = ['<< /Type /Catalog /Pages 2 0 R >>', None, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
    kids = []

    def add(body):
        objects.append(body)
        return len(objects)

    def stream(entries, data):
        return add(f'<< {entries} /Length {len(data)} >>\nstream\n'.encode() + data + b'\nendstream')

    for lines, picture in PAGES:
        width, height = (842, 595) if picture and picture.width > picture.height else (595, 842)
        draw, resources = '', '/Font << /F 3 0 R >>'
        if picture:
            data = io.BytesIO()
            picture.save(data, 'JPEG', quality=60)
            image = stream(f'/Type /XObject /Subtype /Image /Width {picture.width} /Height {picture.height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /DCTDecode', data.getvalue())
            draw = f'q {width} 0 0 {height} 0 0 cm /I Do Q\n'
            resources += f' /XObject << /I {image} 0 R >>'
        for i, line in enumerate(lines):
            draw += f'BT /F 14 Tf {3 if picture else 0} Tr 60 {750 - i * 38} Td ({line}) Tj ET\n'
        content = stream('', draw.encode())
        kids.append(add(f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {width} {height}] /Resources << {resources} >> /Contents {content} 0 R >>'))
    objects[1] = f'<< /Type /Pages /Count {len(kids)} /Kids [{" ".join(f"{kid} 0 R" for kid in kids)}] >>'

    out, places = b'%PDF-1.4\n', []
    for number, body in enumerate(objects, 1):
        places.append(len(out))
        out += f'{number} 0 obj\n'.encode() + (body if isinstance(body, bytes) else body.encode()) + b'\nendobj\n'
    table = ''.join(f'{place:010} 00000 n \n' for place in places)
    return out + f'xref\n0 {len(objects) + 1}\n0000000000 65535 f \n{table}trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{len(out)}\n%%EOF\n'.encode()


def docx(paragraphs):
    main = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'
    files = {
        '[Content_Types].xml': f'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="{main}"/></Types>',
        '_rels/.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
        'word/document.xml': '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + ''.join(f'<w:p><w:r><w:t>{text}</w:t></w:r></w:p>' for text in paragraphs) + '</w:body></w:document>',
    }
    data = io.BytesIO()
    with zipfile.ZipFile(data, 'w', zipfile.ZIP_DEFLATED) as archive:
        for name, body in files.items():
            archive.writestr(zipfile.ZipInfo(name), '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + body)
    return data.getvalue()


(HERE / 'sample.pdf').write_bytes(pdf())
(HERE / 'sample.docx').write_bytes(docx(['Bins go out on Tuesday evening.', 'The recycling is collected every second week.']))
