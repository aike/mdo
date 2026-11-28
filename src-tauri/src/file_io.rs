use encoding_rs::{Encoding, UTF_16BE, UTF_16LE, UTF_8};
use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadedFile {
    /// 改行は LF に正規化済み
    text: String,
    encoding: String,
    bom: bool,
    eol: String,
    /// デコード時に不正なバイト列があった（文字化けの可能性）
    had_errors: bool,
}

#[tauri::command]
pub fn read_text_file(path: String, encoding: Option<String>) -> Result<LoadedFile, String> {
    let bytes = std::fs::read(&path).map_err(|e| match e.kind() {
        std::io::ErrorKind::NotFound => "NOT_FOUND".to_string(),
        _ => e.to_string(),
    })?;
    Ok(decode(&bytes, encoding.as_deref()))
}

fn detect(bytes: &[u8], forced: Option<&str>) -> (&'static Encoding, usize) {
    let bom = Encoding::for_bom(bytes);
    if let Some(label) = forced {
        let enc = Encoding::for_label(label.as_bytes()).unwrap_or(UTF_8);
        let bom_len = match bom {
            Some((e, len)) if e == enc => len,
            _ => 0,
        };
        return (enc, bom_len);
    }
    if let Some(found) = bom {
        return found;
    }
    if std::str::from_utf8(bytes).is_ok() {
        return (UTF_8, 0);
    }
    let mut det = chardetng::EncodingDetector::new(chardetng::Iso2022JpDetection::Allow);
    det.feed(bytes, true);
    (det.guess(Some(b"jp"), chardetng::Utf8Detection::Allow), 0)
}

fn decode(bytes: &[u8], forced: Option<&str>) -> LoadedFile {
    let (enc, bom_len) = detect(bytes, forced);
    let (text, had_errors) = enc.decode_without_bom_handling(&bytes[bom_len..]);
    let eol = if text.contains("\r\n") {
        "CRLF"
    } else if text.contains('\n') {
        "LF"
    } else if text.contains('\r') {
        "CR"
    } else {
        "LF"
    };
    let text = text.replace("\r\n", "\n").replace('\r', "\n");
    LoadedFile {
        text,
        encoding: enc.name().to_string(),
        bom: bom_len > 0,
        eol: eol.to_string(),
        had_errors,
    }
}

fn encode(text: &str, encoding: &str, bom: bool, eol: &str) -> Result<Vec<u8>, String> {
    let text = match eol {
        "CRLF" => text.replace('\n', "\r\n"),
        "CR" => text.replace('\n', "\r"),
        _ => text.to_string(),
    };
    let enc = Encoding::for_label(encoding.as_bytes()).ok_or("UNKNOWN_ENCODING")?;
    let mut out = Vec::with_capacity(text.len() + 3);
    if enc == UTF_16LE || enc == UTF_16BE {
        let le = enc == UTF_16LE;
        let units = std::iter::once(0xFEFFu16)
            .filter(|_| bom)
            .chain(text.encode_utf16());
        for u in units {
            out.extend_from_slice(&if le { u.to_le_bytes() } else { u.to_be_bytes() });
        }
        return Ok(out);
    }
    if enc == UTF_8 && bom {
        out.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
    }
    let (bytes, _, had_errors) = enc.encode(&text);
    if had_errors {
        // Shift_JIS 等で表現できない文字がある
        return Err("UNMAPPABLE".into());
    }
    out.extend_from_slice(&bytes);
    Ok(out)
}

#[tauri::command]
pub fn write_text_file(
    path: String,
    text: String,
    encoding: String,
    bom: bool,
    eol: String,
) -> Result<(), String> {
    let bytes = encode(&text, &encoding, bom, &eol)?;
    std::fs::write(&path, bytes).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_sjis_crlf() {
        let src = encoding_rs::SHIFT_JIS
            .encode("日本語のテキストです。漢字とカタカナ、ひらがな。\r\n二行目も日本語で書かれています。\r\n")
            .0;
        let f = decode(&src, None);
        assert_eq!(f.encoding, "Shift_JIS");
        assert_eq!(f.eol, "CRLF");
        assert!(f.text.starts_with("日本語のテキスト"));
        assert!(!f.text.contains('\r'));
        assert_eq!(encode(&f.text, &f.encoding, f.bom, &f.eol).unwrap(), src.to_vec());
    }

    #[test]
    fn utf8_bom_and_utf16() {
        let f = decode(b"\xEF\xBB\xBFabc\n", None);
        assert!(f.bom && f.encoding == "UTF-8" && f.text == "abc\n");
        let u16 = encode("あ\n", "UTF-16LE", true, "LF").unwrap();
        assert_eq!(u16, vec![0xFF, 0xFE, 0x42, 0x30, 0x0A, 0x00]);
        let f = decode(&u16, None);
        assert!(f.bom && f.encoding == "UTF-16LE" && f.text == "あ\n");
    }

    #[test]
    fn unmappable() {
        assert_eq!(encode("😀", "Shift_JIS", false, "LF").unwrap_err(), "UNMAPPABLE");
    }
}
