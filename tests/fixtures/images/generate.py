# Gera as imagens de referência dos testes de validação (tests/unit/image-validation.test.ts e
# tests/integration/image-upload.test.ts). Conteúdo sintético (formas e texto fictício), sem
# metadados nem dados pessoais. Não é executado pelos testes; os arquivos gerados são versionados.
# Uso: python tests/fixtures/images/generate.py   (requer Pillow)
import os

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))


def canvas(width=96, height=64):
    image = Image.new('RGB', (width, height), 'white')
    draw = ImageDraw.Draw(image)
    for x in range(0, width, 6):
        draw.line([(x, 0), (width - x, height)], fill=(x * 2 % 256, x * 5 % 256, x * 9 % 256))
    draw.rectangle([0, 0, width - 1, height // 5], fill='red')
    draw.text((4, height // 2), 'NOTA 12,34', fill='black')
    return image


def save(image, name, **options):
    path = os.path.join(HERE, name)
    image.save(path, **options)
    with Image.open(path) as check:  # precisa abrir e decodificar
        check.load()


rgb = canvas()
save(rgb, 'jpeg-base-444.jpg', quality=85, subsampling=0)
save(rgb, 'jpeg-base-422.jpg', quality=85, subsampling=1)
save(rgb, 'jpeg-base-420.jpg', quality=85, subsampling=2)
save(rgb, 'jpeg-optimized.jpg', quality=85, optimize=True)
save(rgb, 'jpeg-progressive-420.jpg', quality=85, subsampling=2, progressive=True)
save(rgb.convert('L'), 'jpeg-progressive-gray.jpg', quality=85, progressive=True)
save(rgb, 'jpeg-restart.jpg', quality=85, restart_marker_blocks=3)
save(rgb, 'jpeg-progressive-restart.jpg', quality=85, progressive=True, restart_marker_rows=1)
save(rgb.convert('CMYK'), 'jpeg-cmyk-adobe.jpg', quality=85)
save(canvas(1, 1), 'jpeg-1x1.jpg')
save(canvas(13, 7), 'jpeg-odd-size.jpg', quality=85, subsampling=2)
save(rgb, 'png-rgb.png')
save(rgb.convert('RGBA'), 'png-rgba.png')
save(rgb.convert('LA'), 'png-gray-alpha.png')
save(rgb.convert('I;16'), 'png-gray16.png')
save(rgb.convert('P', palette=Image.ADAPTIVE, colors=4), 'png-palette-4.png')
save(rgb.convert('P', palette=Image.ADAPTIVE, colors=16), 'png-palette-trns.png', transparency=0)
save(rgb.convert('1'), 'png-1bit.png')
save(rgb, 'png-rgb-trns.png', transparency=(255, 255, 255))
save(rgb, 'png-dpi.png', dpi=(150, 150))
save(canvas(1, 1), 'png-1x1.png')
