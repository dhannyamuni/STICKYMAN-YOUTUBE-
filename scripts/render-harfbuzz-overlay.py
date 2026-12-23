#!/usr/bin/env python3
"""Render transparent RGBA PNG overlay frames with true Pango/HarfBuzz shaping
(full Tamil conjunct & vowel-sign shaping via libpangocairo + Noto Sans Tamil)
and crisp semi-transparent dark rounded pill backdrops via Cairo.

Usage:
  python3 scripts/render-harfbuzz-overlay.py --json '{"out":"...","width":1920,"height":1080,"headline":"...","caption":"...","vertical":false}'
"""

import ctypes
import ctypes.util
import json
import math
import sys

CAIRO_FORMAT_ARGB32 = 0
PANGO_ALIGN_CENTER = 1


def _load_shared_lib(name: str, fallbacks: list[str]):
    candidates: list[str] = []
    found = ctypes.util.find_library(name)
    if found:
        candidates.append(found)
    candidates.extend(fallbacks)
    last_err: Exception | None = None
    for candidate in candidates:
        try:
            return ctypes.CDLL(candidate)
        except OSError as exc:
            last_err = exc
    raise RuntimeError(
        f"Unable to load shared library '{name}'. Install Cairo/Pango/GLib system libraries (see requirements.txt). Last error: {last_err}"
    )


cairo = _load_shared_lib('cairo', [
    'libcairo.so.2',
    '/usr/lib/x86_64-linux-gnu/libcairo.so.2',
    '/usr/lib/aarch64-linux-gnu/libcairo.so.2',
    '/opt/homebrew/lib/libcairo.2.dylib',
    '/usr/local/lib/libcairo.2.dylib',
])
pango = _load_shared_lib('pango-1.0', [
    'libpango-1.0.so.0',
    '/usr/lib/x86_64-linux-gnu/libpango-1.0.so.0',
    '/usr/lib/aarch64-linux-gnu/libpango-1.0.so.0',
    '/opt/homebrew/lib/libpango-1.0.0.dylib',
    '/usr/local/lib/libpango-1.0.0.dylib',
])
pangocairo = _load_shared_lib('pangocairo-1.0', [
    'libpangocairo-1.0.so.0',
    '/usr/lib/x86_64-linux-gnu/libpangocairo-1.0.so.0',
    '/usr/lib/aarch64-linux-gnu/libpangocairo-1.0.so.0',
    '/opt/homebrew/lib/libpangocairo-1.0.0.dylib',
    '/usr/local/lib/libpangocairo-1.0.0.dylib',
])
gobject = _load_shared_lib('gobject-2.0', [
    'libgobject-2.0.so.0',
    '/usr/lib/x86_64-linux-gnu/libgobject-2.0.so.0',
    '/usr/lib/aarch64-linux-gnu/libgobject-2.0.so.0',
    '/opt/homebrew/lib/libgobject-2.0.0.dylib',
    '/usr/local/lib/libgobject-2.0.0.dylib',
])

# Cairo signatures
cairo.cairo_image_surface_create.restype = ctypes.c_void_p
cairo.cairo_image_surface_create.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_int]
cairo.cairo_create.restype = ctypes.c_void_p
cairo.cairo_create.argtypes = [ctypes.c_void_p]
cairo.cairo_surface_write_to_png.argtypes = [ctypes.c_void_p, ctypes.c_char_p]
cairo.cairo_destroy.argtypes = [ctypes.c_void_p]
cairo.cairo_surface_destroy.argtypes = [ctypes.c_void_p]
cairo.cairo_new_sub_path.argtypes = [ctypes.c_void_p]
cairo.cairo_arc.argtypes = [ctypes.c_void_p, ctypes.c_double, ctypes.c_double, ctypes.c_double, ctypes.c_double, ctypes.c_double]
cairo.cairo_close_path.argtypes = [ctypes.c_void_p]
cairo.cairo_set_source_rgba.argtypes = [ctypes.c_void_p, ctypes.c_double, ctypes.c_double, ctypes.c_double, ctypes.c_double]
cairo.cairo_fill_preserve.argtypes = [ctypes.c_void_p]
cairo.cairo_fill.argtypes = [ctypes.c_void_p]
cairo.cairo_stroke.argtypes = [ctypes.c_void_p]
cairo.cairo_set_line_width.argtypes = [ctypes.c_void_p, ctypes.c_double]
cairo.cairo_move_to.argtypes = [ctypes.c_void_p, ctypes.c_double, ctypes.c_double]

# Pango / PangoCairo signatures
pangocairo.pango_cairo_create_layout.restype = ctypes.c_void_p
pangocairo.pango_cairo_create_layout.argtypes = [ctypes.c_void_p]
pangocairo.pango_cairo_show_layout.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
pango.pango_font_description_from_string.restype = ctypes.c_void_p
pango.pango_font_description_from_string.argtypes = [ctypes.c_char_p]
pango.pango_font_description_free.argtypes = [ctypes.c_void_p]
pango.pango_layout_set_font_description.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
pango.pango_layout_set_text.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int]
pango.pango_layout_set_alignment.argtypes = [ctypes.c_void_p, ctypes.c_int]
pango.pango_layout_set_width.argtypes = [ctypes.c_void_p, ctypes.c_int]
pango.pango_layout_get_pixel_size.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_int)]
gobject.g_object_unref.argtypes = [ctypes.c_void_p]

PANGO_SCALE = 1024


def rounded_rect(cr, x, y, w, h, r):
    r = min(r, w / 2.0, h / 2.0)
    cairo.cairo_new_sub_path(cr)
    cairo.cairo_arc(cr, x + w - r, y + r, r, -math.pi / 2, 0)
    cairo.cairo_arc(cr, x + w - r, y + h - r, r, 0, math.pi / 2)
    cairo.cairo_arc(cr, x + r, y + h - r, r, math.pi / 2, math.pi)
    cairo.cairo_arc(cr, x + r, y + r, r, math.pi, 3 * math.pi / 2)
    cairo.cairo_close_path(cr)


def draw_pill_text(cr, text, canvas_w, center_y, font_desc_str, pad_x, pad_y, radius, max_text_w, bg_rgba, border_rgba, text_rgba):
    layout = pangocairo.pango_cairo_create_layout(cr)
    font_desc = pango.pango_font_description_from_string(font_desc_str.encode('utf-8'))
    pango.pango_layout_set_font_description(layout, font_desc)
    pango.pango_layout_set_alignment(layout, PANGO_ALIGN_CENTER)
    pango.pango_layout_set_width(layout, int(max_text_w * PANGO_SCALE))
    encoded = text.encode('utf-8')
    pango.pango_layout_set_text(layout, encoded, len(encoded))

    tw = ctypes.c_int(0)
    th = ctypes.c_int(0)
    pango.pango_layout_get_pixel_size(layout, ctypes.byref(tw), ctypes.byref(th))

    box_w = tw.value + pad_x * 2
    box_h = th.value + pad_y * 2
    box_x = (canvas_w - box_w) / 2.0
    box_y = center_y - box_h / 2.0

    # Soft outer shadow
    rounded_rect(cr, box_x, box_y + 4, box_w, box_h, radius)
    cairo.cairo_set_source_rgba(cr, 0.02, 0.04, 0.09, 0.34)
    cairo.cairo_fill(cr)

    # Dark semi-transparent rounded pill backdrop (rgba(15, 23, 42, 0.72) default)
    rounded_rect(cr, box_x, box_y, box_w, box_h, radius)
    cairo.cairo_set_source_rgba(cr, *bg_rgba)
    cairo.cairo_fill_preserve(cr)

    # Subtle hairline border
    cairo.cairo_set_source_rgba(cr, *border_rgba)
    cairo.cairo_set_line_width(cr, 1.8)
    cairo.cairo_stroke(cr)

    # Crisp shaped text centered inside pill
    # Remember pango_layout_set_width centers inside max_text_w, so anchor left edge at (canvas_w - max_text_w) / 2
    text_origin_x = (canvas_w - max_text_w) / 2.0
    text_origin_y = box_y + pad_y

    # Tiny text drop shadow
    cairo.cairo_move_to(cr, text_origin_x, text_origin_y + 1.5)
    cairo.cairo_set_source_rgba(cr, 0.0, 0.0, 0.0, 0.45)
    pangocairo.pango_cairo_show_layout(cr, layout)

    # Foreground text
    cairo.cairo_move_to(cr, text_origin_x, text_origin_y)
    cairo.cairo_set_source_rgba(cr, *text_rgba)
    pangocairo.pango_cairo_show_layout(cr, layout)

    pango.pango_font_description_free(font_desc)
    gobject.g_object_unref(layout)
    return box_w, box_h


def main():
    if len(sys.argv) < 3 or sys.argv[1] != '--json':
        sys.stderr.write('Usage: render-harfbuzz-overlay.py --json <payload>\n')
        sys.exit(2)

    cfg = json.loads(sys.argv[2])
    out_path = cfg['out']
    width = int(cfg.get('width', 1920))
    height = int(cfg.get('height', 1080))
    vertical = bool(cfg.get('vertical', height > width))
    headline = (cfg.get('headline') or '').strip()
    caption = (cfg.get('caption') or '').strip()
    pill_only = bool(cfg.get('pillOnly', False))
    thumbnail_mode = bool(cfg.get('thumbnail', False))

    bg_rgba = tuple(cfg.get('bgRgba', [15 / 255.0, 23 / 255.0, 42 / 255.0, 0.72]))
    border_rgba = (1.0, 1.0, 1.0, 0.16)
    text_rgba = (1.0, 1.0, 1.0, 1.0)

    if thumbnail_mode:
        # Heavy bold outlined hook text with hard offset drop shadow (zero pill clutter)
        surface = cairo.cairo_image_surface_create(CAIRO_FORMAT_ARGB32, width, height)
        cr = cairo.cairo_create(surface)
        pangocairo.pango_cairo_layout_path.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
        cairo.cairo_set_line_join.argtypes = [ctypes.c_void_p, ctypes.c_int]
        cairo.cairo_stroke_preserve.argtypes = [ctypes.c_void_p]
        hook = (headline or caption).strip()
        if hook:
            max_w = width * (0.88 if vertical else 0.86)
            pt = round(width * 0.088) if vertical else round(height * 0.105)
            min_pt = round(width * 0.044) if vertical else round(height * 0.052)
            layout = pangocairo.pango_cairo_create_layout(cr)
            pango.pango_layout_set_alignment(layout, PANGO_ALIGN_CENTER)
            pango.pango_layout_set_width(layout, int(max_w * PANGO_SCALE))
            encoded = hook.encode('utf-8')
            pango.pango_layout_set_text(layout, encoded, len(encoded))
            tw = ctypes.c_int(0)
            th = ctypes.c_int(0)
            while pt >= min_pt:
                fd = pango.pango_font_description_from_string(f'Noto Sans Tamil, DejaVu Sans Ultra-Bold {pt}'.encode('utf-8'))
                pango.pango_layout_set_font_description(layout, fd)
                pango.pango_layout_get_pixel_size(layout, ctypes.byref(tw), ctypes.byref(th))
                pango.pango_font_description_free(fd)
                if th.value <= height * (0.28 if vertical else 0.34) and tw.value <= max_w:
                    break
                pt -= 4
            tx = (width - max_w) / 2.0
            ty = height * 0.065 if vertical else height * 0.06
            stroke_w = max(8.0, pt * 0.24)
            shadow = max(5.0, pt * 0.1)
            cairo.cairo_set_line_join(cr, 1)  # CAIRO_LINE_JOIN_ROUND

            # Offset drop shadow
            cairo.cairo_move_to(cr, tx + shadow, ty + shadow)
            pangocairo.pango_cairo_layout_path(cr, layout)
            cairo.cairo_set_source_rgba(cr, 0.0, 0.0, 0.0, 0.92)
            cairo.cairo_set_line_width(cr, stroke_w)
            cairo.cairo_stroke_preserve(cr)
            cairo.cairo_fill(cr)

            # Thick black outline + vivid yellow fill
            cairo.cairo_move_to(cr, tx, ty)
            pangocairo.pango_cairo_layout_path(cr, layout)
            cairo.cairo_set_source_rgba(cr, 0.03, 0.03, 0.04, 1.0)
            cairo.cairo_set_line_width(cr, stroke_w)
            cairo.cairo_stroke_preserve(cr)
            cairo.cairo_set_source_rgba(cr, 1.0, 0.88, 0.2, 1.0)
            cairo.cairo_fill(cr)

            gobject.g_object_unref(layout)
        cairo.cairo_surface_write_to_png(surface, out_path.encode('utf-8'))
        cairo.cairo_destroy(cr)
        cairo.cairo_surface_destroy(surface)
        print(json.dumps({'ok': True, 'width': width, 'height': height, 'thumbnail': True}))
        return

    if pill_only:
        surface = cairo.cairo_image_surface_create(CAIRO_FORMAT_ARGB32, width, height)
        cr = cairo.cairo_create(surface)
        bw, bh = draw_pill_text(
            cr,
            caption or headline,
            width,
            height / 2.0,
            'Noto Sans Tamil, DejaVu Sans Bold 30',
            32,
            16,
            20,
            width - 80,
            bg_rgba,
            border_rgba,
            text_rgba,
        )
        cairo.cairo_surface_write_to_png(surface, out_path.encode('utf-8'))
        cairo.cairo_destroy(cr)
        cairo.cairo_surface_destroy(surface)
        print(json.dumps({'ok': True, 'pillWidth': bw, 'pillHeight': bh}))
        return

    surface = cairo.cairo_image_surface_create(CAIRO_FORMAT_ARGB32, width, height)
    cr = cairo.cairo_create(surface)

    min_dim = min(width, height)
    if headline:
        title_pt = round(width * 0.036) if vertical else round(min_dim * 0.032)
        title_y = height * 0.085 if vertical else height * 0.095
        draw_pill_text(
            cr,
            headline,
            width,
            title_y,
            f'Noto Sans Tamil, DejaVu Sans Bold {title_pt}',
            round(title_pt * 0.95),
            round(title_pt * 0.45),
            round(title_pt * 0.58),
            width * (0.86 if vertical else 0.80),
            bg_rgba,
            border_rgba,
            text_rgba,
        )

    if caption:
        cap_pt = round(width * 0.032) if vertical else round(min_dim * 0.029)
        cap_y = height * 0.905 if vertical else height * 0.895
        draw_pill_text(
            cr,
            caption,
            width,
            cap_y,
            f'Noto Sans Tamil, DejaVu Sans Bold {cap_pt}',
            round(cap_pt * 0.95),
            round(cap_pt * 0.48),
            round(cap_pt * 0.55),
            width * (0.84 if vertical else 0.80),
            bg_rgba,
            border_rgba,
            text_rgba,
        )

    cairo.cairo_surface_write_to_png(surface, out_path.encode('utf-8'))
    cairo.cairo_destroy(cr)
    cairo.cairo_surface_destroy(surface)
    print(json.dumps({'ok': True, 'width': width, 'height': height}))


if __name__ == '__main__':
    main()
