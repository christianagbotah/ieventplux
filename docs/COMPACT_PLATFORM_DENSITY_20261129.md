# Compact platform density
Owner request: reduce oversized controls and unnecessary scrolling across all surfaces.
Shared web defaults: buttons and inputs 36 CSS px on desktop, 44px minimum for coarse pointer; explicit large variants retained. Compact cards, fields, tables, tabs, modals and header. Preserve mobile input font size to avoid iOS zoom, focus, safe areas and split scrolling.
Native: 44dp routine shared controls, 48dp critical confirmation actions, 14sp body retained, compact shared form/card/hero/dialog spacing and tab bar; system text scaling retained.
No global zoom, no blanket scaling of images, no changes to authorization or transactions. Login, Discover, Create and Account custom screens receive a focused compact pass. Intrinsic-width shared actions with explicit full-width opt-in for primary form submits. Remaining screens with hardcoded oversized layouts still require audit and visual acceptance at 320/390/1440 widths and increased font size.
