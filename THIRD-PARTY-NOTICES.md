# Third-party notices

This file lists the third-party software PearOffice uses. "VERIFY" marks a detail that hasn't been confirmed.

The repository contains no third-party binaries, fonts, icons or copied snippets. It includes two third-party items: a licence text, and `converter/core.patch`, which quotes a few lines of ONLYOFFICE core's build files.

## Direct dependencies

| Name | Version | Used for | Licence | Project | How it is included |
|---|---|---|---|---|---|
| ONLYOFFICE sdkjs | 10.0.0.176, commit `c1a29cc83824661d799711be14ef12b6125302f3` | Document editing and layout | **AGPL-3.0-only with additional terms** (copyleft). Non-code content is CC BY-SA 4.0. | <https://github.com/ONLYOFFICE/sdkjs> | Downloaded by `npm run engine` |
| ONLYOFFICE core (`x2t` converter) | 10.0.0.176, commit `76af764fcb777291098c73728044249b6893af6a` | DOCX conversion | **AGPL-3.0-only with additional terms** (copyleft) | <https://github.com/ONLYOFFICE/core> | Downloaded and built by `npm run converter`, or installed separately |
| fflate | 0.8.4 | Creating and reading OOXML documents | MIT | <https://github.com/101arrowz/fflate> | Bundled in Windows installer & npm dev dependency |
| Tauri v2 (`tauri`, `tauri-build`, `wry`, `tao`, `webview2-com`) | 2.13.1 | Native Windows desktop shell (WebView2) | MIT OR Apache-2.0 | <https://tauri.app> | Compiled into `pearoffice-tauri.exe` |
| Inno Setup | 6.7.3 | Windows installer packaging | Inno Setup Licence (permissive) | <https://jrsoftware.org/isinfo.php> | Build tool (`npm run installer`); not distributed |

## Tools

| Name | Version | Used for | Licence | Project | How it is included |
|---|---|---|---|---|---|
| Node.js | 22.12 or later (26.x in current local installer) | Local loopback host & tests | MIT; bundled components have their own licences | <https://nodejs.org> | Bundled as `runtime/node.exe` in Windows installer (or installed separately for dev) |
| Python | 3 | Building the engine and converter | PSF-2.0 | <https://www.python.org> | Installed separately |
| Git | Any recent version | Downloading source code | **GPL-2.0** (copyleft) | <https://git-scm.com> | Installed separately |
| Visual Studio 2022 | 17 | Compiling the converter | **Proprietary** | <https://visualstudio.microsoft.com> | Installed separately |
| ONLYOFFICE build_tools | 10.0.0.176, commit `8cccb383182f45f5171a7c6d62f49ebf37aab400` | Helper scripts used to download converter libraries | **AGPL-3.0** | <https://github.com/ONLYOFFICE/build_tools> | Downloaded by `npm run converter` |
| Qt `qmake` | 5.15.2 | Generating the converter's build files | **GPL-3.0 with Qt exceptions** (VERIFY) | <https://www.qt.io> | Source downloaded by `npm run converter`; not part of the converter |

## Code inside ONLYOFFICE sdkjs

These arrive with the engine download. None are in this repository.

| Name | Version | Used for | Licence | Project |
|---|---|---|---|---|
| jQuery | 3.2.1 | Page element handling | MIT | <https://jquery.com> |
| XRegExp | 3.0.0 | Text patterns | MIT | <https://xregexp.com> |
| iScroll | 5.2.0 | Touch scrolling | MIT | <http://cubiq.org/license> |
| delta.js | VERIFY | Comparing document trees | MIT, © 2011 Lorenz Schori | VERIFY |
| gifuct-js | VERIFY | Reading GIF images | MIT, © 2015 Matt Way (modified by ONLYOFFICE) | <https://github.com/matt-way/gifuct-js> |
| EasySAX | VERIFY | Reading XML | VERIFY | VERIFY |
| Polyfills in `vendor/polyfill.js` | VERIFY | Older browser support | VERIFY | VERIFY |
| FreeType | VERIFY | Font rendering | FreeType Licence | <https://github.com/freetype/freetype> |
| HarfBuzz | VERIFY | Text shaping | MIT | <https://github.com/harfbuzz/harfbuzz> |
| Hyphen | VERIFY | Hyphenation | MPL (weak copyleft; VERIFY version) | <https://github.com/hunspell/hyphen> |
| Hunspell | VERIFY | Spell checking (turned off here) | MPL (weak copyleft; VERIFY version) | <https://github.com/hunspell/hunspell> |
| zlib | VERIFY | ZIP files | VERIFY | VERIFY |

The last five rows are compiled into the engine's WebAssembly files. They are inferred from the engine's features and the ONLYOFFICE core list, so confirm them against the build source.

## Code inside the x2t converter

These are part of the converter built by `npm run converter`. The build script downloads some of them. The rest come with ONLYOFFICE core.

| Name | Version | Used for | Licence | Project |
|---|---|---|---|---|
| Boost (Filesystem, Date Time, Regex, System) | 1.72.0 | General C++ support | BSL-1.0 | <https://www.boost.org> |
| ICU | 74.2 | Unicode text | Unicode License V3 | <https://github.com/unicode-org/icu> |
| Crypto++ | 8.7 | Encrypted files | BSL-1.0 | <https://github.com/weidai11/cryptopp> |
| FreeType | 2.10.4 | Fonts | FreeType Licence | <https://github.com/freetype/freetype> |
| HarfBuzz | 8.3.0, commit `894a1f72ee93` | Text shaping | MIT | <https://github.com/harfbuzz/harfbuzz> |
| Brotli | Commit `a47d7475063e` | Compressed fonts | MIT | <https://github.com/google/brotli> |
| Hyphen | Commit `fe407bbb325b` | Hyphenation | GPL-2.0, LGPL-2.1 or MPL-1.1, at the user's choice | <https://github.com/hunspell/hyphen> |
| libxml2 | 2.16.0 development, commit `39b66eb2089f` | XML | MIT | <https://github.com/GNOME/libxml2> |
| zlib | 1.2.11 | ZIP files | zlib | <https://zlib.net> |
| Gumbo | Commit `aa91b27b02c0` | HTML | Apache-2.0 | <https://github.com/google/gumbo-parser> |
| Katana | Commit `be6df458d454` | CSS | MIT | <https://github.com/jasenhuang/katana-parser> |
| MD4C | Commit `481fbfbdf72d` | Markdown | MIT | <https://github.com/mity/md4c> |
| libetonyek | Commit `cb396b4a9453` | iWork files | MPL-2.0 | <https://github.com/LibreOffice/libetonyek> |
| libodfgen | Commit `8ef8c171ebe3` | iWork files | LGPL or MPL-2.0, at the user's choice | <https://github.com/Distrotech/libodfgen> |
| librevenge | Commit `becd044b519a` | iWork files | LGPL or MPL-2.0, at the user's choice | <https://github.com/Distrotech/librevenge> |
| GLM | Commit `33b4a621a697` | iWork files | MIT (also offered under the Happy Bunny License) | <https://github.com/g-truc/glm> |
| mdds | Commit `0783158939c6` | iWork files | MIT | <https://github.com/kohei-us/mdds> |
| POLE | 0.5.3 | Older Office files | BSD-3-Clause | <https://github.com/otofoto/Pole> |
| Anti-Grain Geometry | 2.4 | Drawing | Modified BSD or the project's own permissive licence | <http://antigrain.com> |
| CxImage | 7.0.2 | Images | CxImage licence (permissive) | VERIFY |
| JasPer | 1.900.1 | JPEG 2000 images | JasPer License 2.0 | <https://github.com/jasper-software/jasper> |
| OpenJPEG | 2.4.0 | JPEG 2000 images | BSD-2-Clause | <https://github.com/uclouvain/openjpeg> |
| libjpeg | 8c | JPEG images | IJG | <https://ijg.org> |
| libpng | 1.5.26 | PNG images | libpng | <http://www.libpng.org> |
| libtiff | 3.9.4 | TIFF images | libtiff | <http://www.libtiff.org> |
| libmng | VERIFY | MNG images | libmng (VERIFY) | <https://sourceforge.net/projects/libmng/> |
| Leptonica | VERIFY | JBIG2 images | BSD-2-Clause (VERIFY) | <http://www.leptonica.org> |
| jbig2enc | VERIFY | JBIG2 images | Apache-2.0 (VERIFY) | <https://github.com/agl/jbig2enc> |
| libpsd | VERIFY | Photoshop images | **LGPL-2.0-or-later** (copyleft) | VERIFY |
| libdcr, based on dcraw | 0.1.8.93 | Camera images | **Own terms, or GPL-2.0-or-later** | <http://www.xdp.it/libdcr/> |
| JBIG-KIT | VERIFY (`jbig.c` revision 1.22) | JBIG images | **GPL-2.0-or-later** (copyleft) | <https://www.cl.cam.ac.uk/~mgk25/jbigkit/> |
| Xpdf | 4.03 | PDF files | **GPL-2.0 or GPL-3.0** (copyleft; VERIFY) | <https://www.xpdfreader.com> |
| DjVuLibre | 3.5 | DjVu files | **GPL-2.0-or-later** (copyleft) | <https://djvu.sourceforge.net> |

ONLYOFFICE Desktop Editors' own copy of `x2t` includes more, such as V8, OpenSSL, libheif, libde265 and x265. They are listed in ONLYOFFICE core's [3DPARTY.md](https://github.com/ONLYOFFICE/core/blob/master/3DPARTY.md).

## Copyleft and other restrictions

- **ONLYOFFICE sdkjs and x2t (AGPL-3.0).** PearOffice's own code is MIT, which can be combined with AGPL code. Anyone distributing the combined app must offer the complete source under the AGPL. The same applies to letting people use a modified version over a network.
- **ONLYOFFICE additional terms.** The app must keep ONLYOFFICE's notices, visibly name it as the original developer, say that the version in use may be modified, and link to the licence. Modified versions must be marked with the date of the changes. The terms give no right to use ONLYOFFICE's trademarks. PearOffice shows this information under **About and Licences**.
- **ONLYOFFICE non-code content (CC BY-SA 4.0).** Icons and images in the engine need attribution, and adapted versions must use the same licence.
- **MPL components.** Changes to their files must be shared under the MPL. This doesn't extend to the rest of the app.
- **Xpdf, DjVuLibre, JBIG-KIT, libdcr and libpsd (GPL and LGPL).** They are part of the converter, so anyone distributing it must offer its complete source, which the AGPL already requires. GPL-3.0 and GPL-2.0-or-later code can be combined with AGPL-3.0 code. libdcr's terms restrict some functions unless full source is offered.
- **x265 (GPL-2.0).** `npm run converter` leaves it out. The copy of `x2t` in ONLYOFFICE Desktop Editors may include it.
- **Unused source with stricter terms.** ONLYOFFICE core's source also contains GPC (`DesktopEditor/agg-2.4/gpc`), which is free for non-commercial use only. It isn't compiled into this build. Remove it from any copy of the source you distribute.
- **Git (GPL-2.0).** It is only run as a separate tool, so it doesn't affect PearOffice's licence.

## Fonts

No fonts are included. The app reads fonts already installed on the user's computer, and those keep their own licences.

## Licence texts

- [`licenses/ONLYOFFICE-sdkjs-LICENSE.txt`](licenses/ONLYOFFICE-sdkjs-LICENSE.txt): GNU AGPL version 3 and ONLYOFFICE's additional terms, copied unchanged from sdkjs 10.0.0.176. ONLYOFFICE core 10.0.0.176 has the same licence file.

If you distribute a build containing the engine, converter or any other component, include that component's licence text and copyright notice as well.
