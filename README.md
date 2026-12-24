# PearOffice

A local-first document editor with a calm, inspector-based interface. It uses ONLYOFFICE's open source engine for DOCX editing, with its own interface on top.

This is an early prototype. It opens, edits and saves DOCX files, but Bold is the only formatting control so far. Work on copies of your documents.

## Features

- Opens DOCX files and saves edited copies as DOCX
- Type and edit text, with Bold, Undo and Redo
- Shows formatting controls in an inspector beside the page
- Follows the system's light or dark theme
- Works offline: documents stay on your computer, and the page can't connect to any other address
- Uses the fonts already installed on your computer

### Current limits

- DOCX only. Password-protected files aren't supported.
- Spell checking is off.
- Characters missing from a document's font may show as empty boxes.
- Tested on Windows only.

## Requirements

- [Node.js](https://nodejs.org) 22.12 or later
- [Python](https://www.python.org) 3, to build the engine
- [Git](https://git-scm.com)
- The ONLYOFFICE `x2t` converter, version 10.0. You can [build it from source](#building-the-converter) or use the copy included with [ONLYOFFICE Desktop Editors](https://github.com/ONLYOFFICE/DesktopEditors).

## Installation

1. Clone this repository and open its folder.
2. Install the development dependency:

   ```
   npm ci
   ```

3. Download and build the engine:

   ```
   npm run engine
   ```

4. Copy `.env.example` to `.env` and set `X2T_PATH`.

## Running

```
npm start
```

Open the address it prints, which is `http://127.0.0.1:4870` by default. Press Ctrl+C to stop.

## Configuration

Set these in `.env` or as environment variables.

| Variable | Required | Purpose |
|---|---|---|
| `X2T_PATH` | Yes | Full path to the `x2t` converter |
| `PORT` | No | Local port. The default is `4870`. |
| `FONT_DIRS` | No | Folders to read fonts from, separated by `;` on Windows and `:` elsewhere. The default is the system's font folders. |
| `PYTHON` | No | Python command used by the build scripts. The default is `python`. |
| `BUILD_JOBS` | No | Number of files `npm run converter` compiles at once. The default is three quarters of the processor's threads. |

After `npm run converter`, set `X2T_PATH` to the full path of `vendor/converter/x2t.exe`. The copy in ONLYOFFICE Desktop Editors is usually at `C:/Program Files/ONLYOFFICE/DesktopEditors/converter/x2t.exe`.

## Building the converter

This works on 64-bit Windows and needs [Visual Studio 2022](https://visualstudio.microsoft.com) with **Desktop development with C++**, as well as Node.js, Python and Git.

```
npm run converter
```

The script downloads the source of `x2t` and its libraries, then builds everything in `vendor/`. It takes a while and uses several gigabytes of disk space. If it stops, run it again to continue from the last finished library. Build logs are in `vendor/converter-logs/`.

The build leaves out three parts that opening and saving DOCX files doesn't need:

| Left out | Effect |
|---|---|
| V8 JavaScript engine | `x2t` can't convert documents to PDF or images |
| libheif and x265 | HEIC pictures aren't converted |
| OpenSSL | `x2t` can't sign documents |

## Example

1. Run `npm run sample` to create `test-output/sample.docx`.
2. Run `npm start`, open the address and choose **Open…**.
3. Pick the sample, select a sentence and choose **B** in the inspector.
4. Choose **Save a Copy** to download the edited DOCX.

## Tests

```
npm test
```

The tests cover DOCX conversion and the local host's access rules. Conversion tests are skipped if `X2T_PATH` isn't set. Editing in the browser isn't covered by automated tests yet.

## How it works

| Path | Purpose |
|---|---|
| `src/server/` | Local host, DOCX conversion and font index |
| `src/web/` | Interface. `engine-adapter.js` is the only file that talks to the engine. |
| `scripts/` | Engine and converter builds, and the sample document |
| `converter/` | Changes to the converter's source, and stand-ins for the parts left out |
| `tests/` | Automated tests |
| `licenses/` | Third-party licence texts |
| `vendor/` | Engine and converter source and builds, created by the scripts and not committed |

The public engine source doesn't include a DOCX reader or writer. The local host therefore uses `x2t` to convert DOCX to the engine's own format, and back again when saving. Temporary files are removed when the app is stopped normally with Ctrl+C.

## Licence

PearOffice's own code is available under the [MIT licence](LICENSE). The exception is `converter/core.patch`, which changes ONLYOFFICE's source and is under the same AGPL terms as that source.

The ONLYOFFICE engine and converter are licensed under the GNU AGPL version 3 with additional terms. If you distribute PearOffice together with them, or let people use a modified version over a network, the AGPL applies to the combined work. That includes offering its complete source code and keeping the ONLYOFFICE attribution visible in the app. See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

PearOffice isn't affiliated with or endorsed by Ascensio System SIA. ONLYOFFICE is its trademark.

## Acknowledgements

- [ONLYOFFICE sdkjs](https://github.com/ONLYOFFICE/sdkjs), the document editing engine
- [ONLYOFFICE core](https://github.com/ONLYOFFICE/core), the source of the `x2t` converter
- [jQuery](https://jquery.com) and [XRegExp](https://xregexp.com), used by the engine
- [fflate](https://github.com/101arrowz/fflate), used to create and check test documents
- [Node.js](https://nodejs.org) and [Python](https://www.python.org)

The full list is in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
