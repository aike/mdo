# Changelog

All notable changes to mdo are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

When a version tag is pushed, the section for that version is used as the GitHub Release notes.

## [Unreleased]

## [1.1.0] - 2026-12-06

### Added

- **Open Recent** in the File menu. Up to 10 recently opened files, shared by all windows.
- Opening a file that is already open in another window brings that window to the front instead of opening it again.
- HTML `<img>` tags are shown in the live preview, including ones inside HTML blocks such as `<p align="center">`. `width` and `height` attributes are supported.

### Changed

- For safety, images (both `![]()` and `<img>`) are loaded only from JPEG / PNG / GIF / WebP / SVG / BMP files in the same folder as the document or below it. Remote URLs, absolute paths and network (UNC) paths are no longer loaded; a placeholder is shown instead.

## [1.0.0] - 2026-11-29

- First release.
