//! Checks evidence logs and signed heads as `docs/STACK.md` specifies them. A second implementation of
//! `packages/evidence`: both must give the same answer on every case of `packages/evidence/vectors.json`.

use curve25519_dalek::edwards::CompressedEdwardsY;
use ed25519_dalek::{Signature, VerifyingKey};
use serde::de::{Deserialize, Deserializer, Error, MapAccess, SeqAccess, Visitor};
use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};

pub const VERSION: i64 = 1;
pub const HEAD_VERSION: i64 = 1;
/// The most a record may nest. `serde_json` reads 127 levels, so any file has room for a record.
const RECORD_LEVELS: usize = 100;
const MAX_SAFE_INTEGER: i64 = (1 << 53) - 1;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Fault {
    Chain,
    Unsigned,
    Malformed,
    Auditor,
    Operator,
    Truncated,
    Rewritten,
}

/// Reads evidence from text. `serde_json` keeps the last of two equal names and hides the first, so a repeated name is
/// refused.
pub fn parse(text: &str) -> Result<Value, serde_json::Error> {
    serde_json::from_str::<Unique>(text).map(|Unique(value)| value)
}

/// A JSON value in which no object repeats a name.
struct Unique(Value);

impl<'de> Deserialize<'de> for Unique {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        deserializer.deserialize_any(UniqueVisitor).map(Unique)
    }
}

struct UniqueVisitor;

impl<'de> Visitor<'de> for UniqueVisitor {
    type Value = Value;

    fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        f.write_str("JSON")
    }
    fn visit_unit<E>(self) -> Result<Value, E> {
        Ok(Value::Null)
    }
    fn visit_bool<E>(self, value: bool) -> Result<Value, E> {
        Ok(value.into())
    }
    fn visit_i64<E>(self, value: i64) -> Result<Value, E> {
        Ok(value.into())
    }
    fn visit_u64<E>(self, value: u64) -> Result<Value, E> {
        Ok(value.into())
    }
    fn visit_f64<E>(self, value: f64) -> Result<Value, E> {
        Ok(value.into())
    }
    fn visit_str<E>(self, value: &str) -> Result<Value, E> {
        Ok(value.into())
    }
    fn visit_seq<A: SeqAccess<'de>>(self, mut items: A) -> Result<Value, A::Error> {
        let mut list = Vec::new();
        while let Some(Unique(item)) = items.next_element()? {
            list.push(item);
        }
        Ok(list.into())
    }
    fn visit_map<A: MapAccess<'de>>(self, mut fields: A) -> Result<Value, A::Error> {
        let mut object = Map::new();
        while let Some((name, Unique(value))) = fields.next_entry::<String, _>()? {
            if object.contains_key(&name) {
                return Err(A::Error::custom(format!(
                    "the name {name:?} appears twice in one object"
                )));
            }
            object.insert(name, value);
        }
        Ok(object.into())
    }
}

/// An integer that JavaScript holds exactly, however it is spelled: `1`, `1.0` and `1e0` are the same number.
pub fn integer(value: &Value) -> Option<i64> {
    let number = value.as_i64().or_else(|| {
        value
            .as_f64()
            .filter(|n| n.fract() == 0.0)
            .map(|n| n as i64)
    })?;
    (-MAX_SAFE_INTEGER..=MAX_SAFE_INTEGER)
        .contains(&number)
        .then_some(number)
}

/// RFC 8785 restricted to integers. `None` for a number that is not a safe integer, or for deep nesting.
pub fn canonical(value: &Value) -> Option<String> {
    canonical_within(value, RECORD_LEVELS)
}

fn canonical_within(value: &Value, levels: usize) -> Option<String> {
    let inner = |value| canonical_within(value, levels - 1);
    Some(match value {
        Value::Array(_) | Value::Object(_) if levels == 0 => return None,
        Value::Array(items) => {
            let items: Option<Vec<_>> = items.iter().map(inner).collect();
            format!("[{}]", items?.join(","))
        }
        Value::Object(fields) => {
            let mut fields: Vec<_> = fields.iter().collect();
            fields.sort_by_cached_key(|(name, _)| name.encode_utf16().collect::<Vec<_>>());
            let fields: Option<Vec<_>> = fields
                .into_iter()
                .map(|(name, value)| Some(format!("{}:{}", json!(name), inner(value)?)))
                .collect();
            format!("{{{}}}", fields?.join(","))
        }
        Value::Number(_) => integer(value)?.to_string(),
        // serde_json escapes exactly what RFC 8785 asks for.
        _ => value.to_string(),
    })
}

pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

/// Lowercase hex of exactly `N` bytes.
pub fn unhex<const N: usize>(text: &str) -> Option<[u8; N]> {
    let digits = text.as_bytes();
    if digits.len() != 2 * N
        || !digits
            .iter()
            .all(|d| matches!(d, b'0'..=b'9' | b'a'..=b'f'))
    {
        return None;
    }
    let mut bytes = [0; N];
    for (byte, pair) in bytes.iter_mut().zip(digits.chunks(2)) {
        *byte = u8::from_str_radix(std::str::from_utf8(pair).ok()?, 16).ok()?;
    }
    Some(bytes)
}

fn hash_entry(entry: &Value) -> Option<String> {
    let mut sealed = Map::new();
    for name in ["v", "seq", "at", "body", "prev"] {
        sealed.insert(name.into(), entry.get(name)?.clone());
    }
    Some(hex(&Sha256::digest(canonical(&sealed.into())?)))
}

/// Checks fields, order, links and hashes. Gives the head, or the position of the first record that fails.
pub fn verify(log: &[Value]) -> Result<String, usize> {
    let mut prev = "0".repeat(64);
    for (i, entry) in log.iter().enumerate() {
        let field = |name: &str| entry.get(name).unwrap_or(&Value::Null);
        let sound = entry.as_object().is_some_and(|fields| fields.len() == 6)
            && integer(field("v")) == Some(VERSION)
            && integer(field("at")).is_some()
            && field("body").is_object()
            && integer(field("seq")) == i64::try_from(i).ok()
            && field("prev").as_str() == Some(&prev);
        let hash = hash_entry(entry).filter(|hash| sound && field("hash").as_str() == Some(hash));
        prev = hash.ok_or(i)?;
    }
    Ok(prev)
}

/// The public keys of both parties. They come from outside the file that is checked.
pub struct Keys {
    auditor: VerifyingKey,
    operator: VerifyingKey,
}

impl Keys {
    /// `None` if a key is not lowercase hex of a sound point, or if both are the same.
    pub fn new(auditor: &str, operator: &str) -> Option<Self> {
        let key = |text| {
            let bytes = unhex::<32>(text)?;
            // Canonical, in the prime-order subgroup, not the identity. Libraries disagree on other points.
            CompressedEdwardsY(bytes).decompress_nist_full()?;
            VerifyingKey::from_bytes(&bytes).ok()
        };
        (auditor != operator).then_some(Keys {
            auditor: key(auditor)?,
            operator: key(operator)?,
        })
    }

    pub fn auditor(&self) -> &VerifyingKey {
        &self.auditor
    }

    pub fn operator(&self) -> &VerifyingKey {
        &self.operator
    }
}

/// Reads a signed head: exactly five fields, each in the one accepted form. Gives its size and hash.
fn read_head(head: &Value) -> Option<(usize, &str, &str, &str)> {
    let text = |name: &str| head.get(name)?.as_str();
    let size = integer(head.get("size")?).filter(|size| *size > 0)?;
    let (hash, auditor, operator) = (text("head")?, text("auditor")?, text("operator")?);
    unhex::<32>(hash)?;
    unhex::<64>(auditor)?;
    unhex::<64>(operator)?;
    let sound = head.as_object()?.len() == 5 && integer(head.get("v")?) == Some(HEAD_VERSION);
    sound.then_some((usize::try_from(size).ok()?, hash, auditor, operator))
}

/// `verify_strict` recomputes R without the cofactor. With a sound key, that leaves no room for an R outside the
/// prime-order subgroup.
pub fn signed_by(key: &VerifyingKey, statement: &Value, signature: &str) -> bool {
    let (Some(message), Some(bytes)) = (canonical(statement), unhex::<64>(signature)) else {
        return false;
    };
    key.verify_strict(message.as_bytes(), &Signature::from_bytes(&bytes))
        .is_ok()
}

fn check_head(log: &[Value], head: &Value, keys: &Keys) -> Result<usize, Fault> {
    let (size, hash, auditor, operator) = read_head(head).ok_or(Fault::Malformed)?;
    let mut statement = json!({
        "kind": "open-co-audit/evidence-head", "v": HEAD_VERSION, "size": size, "head": hash, "role": "auditor",
    });
    if !signed_by(&keys.auditor, &statement, auditor) {
        return Err(Fault::Auditor);
    }
    statement["role"] = "operator".into();
    statement["auditor"] = auditor.into();
    if !signed_by(&keys.operator, &statement, operator) {
        return Err(Fault::Operator);
    }
    let last = log.get(size - 1).ok_or(Fault::Truncated)?;
    if last["hash"] != hash {
        return Err(Fault::Rewritten);
    }
    Ok(size)
}

/// Checks the chain, then every signed head against it. Gives the number of records both parties signed.
pub fn verify_signed(log: &[Value], heads: &[Value], keys: &Keys) -> Result<usize, Fault> {
    verify(log).map_err(|_| Fault::Chain)?;
    let mut covered = 0;
    for head in heads {
        covered = covered.max(check_head(log, head, keys)?);
    }
    if covered == 0 {
        Err(Fault::Unsigned)
    } else {
        Ok(covered)
    }
}
