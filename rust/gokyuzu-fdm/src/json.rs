//! A small dependency-free JSON reader for the init-time inputs (aircraft spec, contacts, runways). Allocates; never
//! used in the step. Numbers are parsed with core's correctly rounded `f64::from_str`, so `JSON.stringify` output (the
//! shortest round-trip form) comes back as the exact same double.
use alloc::{boxed::Box, string::String, vec::Vec};

#[derive(Clone, Debug, PartialEq)]
pub enum Json {
    Null,
    Bool(bool),
    Num(f64),
    Str(String),
    Arr(Vec<Json>),
    Obj(Vec<(String, Json)>),
}

pub static NULL: Json = Json::Null;

impl Json {
    /// Object member (Null when absent or not an object) — like `o.k` giving undefined.
    pub fn get(&self, k: &str) -> &Json {
        if let Json::Obj(v) = self { for (kk, vv) in v { if kk == k { return vv; } } }
        &NULL
    }
    pub fn at(&self, i: usize) -> &Json { if let Json::Arr(v) = self { v.get(i).unwrap_or(&NULL) } else { &NULL } }
    pub fn len(&self) -> usize { match self { Json::Arr(v) => v.len(), Json::Obj(v) => v.len(), _ => 0 } }
    pub fn is_null(&self) -> bool { matches!(self, Json::Null) }
    pub fn as_arr(&self) -> &[Json] { if let Json::Arr(v) = self { v } else { &[] } }
    /// A number (None for undefined / null / non-number: the `??` default applies).
    pub fn num(&self) -> Option<f64> { if let Json::Num(n) = self { Some(*n) } else { None } }
    pub fn f(&self, k: &str) -> Option<f64> { self.get(k).num() }
    pub fn f_or(&self, k: &str, d: f64) -> f64 { self.get(k).num().unwrap_or(d) }
    pub fn str(&self) -> Option<&str> { if let Json::Str(s) = self { Some(s) } else { None } }
    pub fn s(&self, k: &str) -> Option<&str> { self.get(k).str() }
    /// JS truthiness.
    pub fn truthy(&self) -> bool {
        match self {
            Json::Null => false,
            Json::Bool(b) => *b,
            Json::Num(n) => crate::js::truthy(*n),
            Json::Str(s) => !s.is_empty(),
            _ => true,
        }
    }
    pub fn b(&self, k: &str) -> bool { self.get(k).truthy() }
}

pub struct Parser<'a> { s: &'a [u8], i: usize }

#[derive(Debug)]
pub struct JsonError(pub usize);

pub fn parse(s: &str) -> Result<Json, JsonError> {
    let mut p = Parser { s: s.as_bytes(), i: 0 };
    let v = p.value()?;
    p.ws();
    if p.i != p.s.len() { return Err(JsonError(p.i)); }
    Ok(v)
}

impl<'a> Parser<'a> {
    fn ws(&mut self) { while self.i < self.s.len() && matches!(self.s[self.i], b' ' | b'\t' | b'\n' | b'\r') { self.i += 1; } }
    fn peek(&self) -> u8 { if self.i < self.s.len() { self.s[self.i] } else { 0 } }
    fn lit(&mut self, w: &str, v: Json) -> Result<Json, JsonError> {
        if self.s[self.i..].starts_with(w.as_bytes()) { self.i += w.len(); Ok(v) } else { Err(JsonError(self.i)) }
    }
    fn value(&mut self) -> Result<Json, JsonError> {
        self.ws();
        match self.peek() {
            b'n' => self.lit("null", Json::Null),
            b't' => self.lit("true", Json::Bool(true)),
            b'f' => self.lit("false", Json::Bool(false)),
            b'"' => Ok(Json::Str(self.string()?)),
            b'[' => {
                self.i += 1;
                let mut v = Vec::new();
                self.ws();
                if self.peek() == b']' { self.i += 1; return Ok(Json::Arr(v)); }
                loop {
                    v.push(self.value()?);
                    self.ws();
                    match self.peek() { b',' => self.i += 1, b']' => { self.i += 1; return Ok(Json::Arr(v)); } _ => return Err(JsonError(self.i)) }
                }
            }
            b'{' => {
                self.i += 1;
                let mut v = Vec::new();
                self.ws();
                if self.peek() == b'}' { self.i += 1; return Ok(Json::Obj(v)); }
                loop {
                    self.ws();
                    let k = self.string()?;
                    self.ws();
                    if self.peek() != b':' { return Err(JsonError(self.i)); }
                    self.i += 1;
                    let val = self.value()?;
                    v.push((k, val));
                    self.ws();
                    match self.peek() { b',' => self.i += 1, b'}' => { self.i += 1; return Ok(Json::Obj(v)); } _ => return Err(JsonError(self.i)) }
                }
            }
            _ => self.number(),
        }
    }
    fn number(&mut self) -> Result<Json, JsonError> {
        let st = self.i;
        while self.i < self.s.len() && matches!(self.s[self.i], b'-' | b'+' | b'.' | b'e' | b'E' | b'0'..=b'9') { self.i += 1; }
        let t = core::str::from_utf8(&self.s[st..self.i]).map_err(|_| JsonError(st))?;
        t.parse::<f64>().map(Json::Num).map_err(|_| JsonError(st))
    }
    fn string(&mut self) -> Result<String, JsonError> {
        if self.peek() != b'"' { return Err(JsonError(self.i)); }
        self.i += 1;
        let mut out: Vec<u8> = Vec::new();
        loop {
            if self.i >= self.s.len() { return Err(JsonError(self.i)); }
            let c = self.s[self.i];
            self.i += 1;
            match c {
                b'"' => break,
                b'\\' => {
                    let e = self.peek();
                    self.i += 1;
                    match e {
                        b'n' => out.push(b'\n'), b't' => out.push(b'\t'), b'r' => out.push(b'\r'), b'b' => out.push(8), b'f' => out.push(12),
                        b'u' => {
                            let mut cp = self.hex4()?;
                            if (0xD800..0xDC00).contains(&cp) && self.s[self.i..].starts_with(b"\\u") {
                                self.i += 2;
                                let lo = self.hex4()?;
                                cp = 0x10000 + ((cp - 0xD800) << 10) + (lo - 0xDC00);
                            }
                            let ch = char::from_u32(cp).unwrap_or('\u{FFFD}');
                            let mut buf = [0u8; 4];
                            out.extend_from_slice(ch.encode_utf8(&mut buf).as_bytes());
                        }
                        x => out.push(x),
                    }
                }
                x => out.push(x),
            }
        }
        String::from_utf8(out).map_err(|_| JsonError(self.i))
    }
    fn hex4(&mut self) -> Result<u32, JsonError> {
        if self.i + 4 > self.s.len() { return Err(JsonError(self.i)); }
        let t = core::str::from_utf8(&self.s[self.i..self.i + 4]).map_err(|_| JsonError(self.i))?;
        self.i += 4;
        u32::from_str_radix(t, 16).map_err(|_| JsonError(self.i))
    }
}

/// Keeps `Box` in scope for callers that build nested values.
pub type BoxJson = Box<Json>;
