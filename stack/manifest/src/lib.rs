//! The manifest: what both parties approved, as `docs/STACK.md` specifies it.

use std::collections::{BTreeMap, BTreeSet};
use std::fmt;

use ed25519_dalek::{Signer, SigningKey};
use open_co_audit_evidence::{Keys, canonical, hex, integer, parse, signed_by, unhex};
use serde_json::{Map, Value, json};

pub const VERSION: i64 = 1;
const SECONDS_PER_DAY: u64 = 86_400;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Role {
    Auditor,
    Operator,
}

impl Role {
    pub const ALL: [Role; 2] = [Role::Auditor, Role::Operator];

    pub fn name(self) -> &'static str {
        match self {
            Role::Auditor => "auditor",
            Role::Operator => "operator",
        }
    }
}

/// Why a well-formed manifest is not valid.
#[derive(Debug, PartialEq, Eq)]
pub enum Refusal {
    Unsigned(Role),
    Signature(Role),
    Expired(String),
    /// The caller holds a manifest with this serial, and this one is not newer.
    Replaced(i64),
}

impl fmt::Display for Refusal {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Refusal::Unsigned(role) => write!(f, "the {} has not signed it", role.name()),
            Refusal::Signature(role) => write!(
                f,
                "the {0} signature does not match this content and the {0} key",
                role.name()
            ),
            Refusal::Expired(date) => write!(f, "it expired at the end of {date}, UTC"),
            Refusal::Replaced(serial) => write!(
                f,
                "you already hold manifest {serial}, and this one is not newer"
            ),
        }
    }
}

/// A manifest whose every field was checked, signed or not.
#[derive(Debug, Clone, PartialEq)]
pub struct Manifest {
    /// Everything but the signatures. This is what both parties sign.
    content: Value,
    signatures: Map<String, Value>,
    serial: i64,
    last_day: u64,
}

impl Manifest {
    /// Refuses a missing field, an unknown one, or a value that is not in the one accepted form.
    pub fn read(text: &str) -> Result<Self, String> {
        let mut content = parse(text).map_err(|error| error.to_string())?;
        let signatures = content
            .as_object_mut()
            .and_then(|fields| fields.remove("signatures"));

        let top = object(&content, "the manifest")?;
        exactly(
            top,
            "the manifest",
            &[
                "v", "serial", "expires", "keys", "images", "weights", "firmware", "terms",
            ],
        )?;
        if integer(&top["v"]) != Some(VERSION) {
            return Err(format!("v is not {VERSION}, the version this tool reads"));
        }
        let serial = whole(&top["serial"], "serial", 1, i64::MAX)?;
        let last_day = top["expires"]
            .as_str()
            .and_then(day)
            .ok_or("expires is not a date like 2027-03-31")?;

        let keys = object(&top["keys"], "keys")?;
        exactly(keys, "keys", &["auditor", "operator"])?;
        let key = |role: Role| keys[role.name()].as_str().unwrap_or_default();
        if Keys::new(key(Role::Auditor), key(Role::Operator)).is_none() {
            return Err("keys are not two different Ed25519 public keys in lowercase hex".into());
        }
        for section in ["images", "weights", "firmware"] {
            approved(&top[section], section)?;
        }
        let terms = object(&top["terms"], "terms")?;
        exactly(
            terms,
            "terms",
            &[
                "reimageDays",
                "exemptPercent",
                "teardowns",
                "exportBytesPerDay",
            ],
        )?;
        whole(&terms["reimageDays"], "terms.reimageDays", 1, i64::MAX)?;
        whole(&terms["exemptPercent"], "terms.exemptPercent", 0, 100)?;
        whole(&terms["teardowns"], "terms.teardowns", 0, i64::MAX)?;
        whole(
            &terms["exportBytesPerDay"],
            "terms.exportBytesPerDay",
            0,
            i64::MAX,
        )?;

        let signatures = match signatures {
            None => Map::new(),
            Some(value) => object(&value, "signatures")?.clone(),
        };
        for (name, signature) in &signatures {
            if !Role::ALL.iter().any(|role| role.name() == name) {
                return Err(format!("signatures has an unknown field {name:?}"));
            }
            if signature.as_str().and_then(unhex::<64>).is_none() {
                return Err(format!("signatures.{name} is not 128 lowercase hex digits"));
            }
        }
        Ok(Manifest {
            content,
            signatures,
            serial,
            last_day,
        })
    }

    pub fn serial(&self) -> i64 {
        self.serial
    }

    pub fn expires(&self) -> &str {
        self.content["expires"].as_str().unwrap_or_default()
    }

    /// What a party signs. `kind` and `role` stop a signature from being reused for something else.
    fn statement(&self, role: Role) -> Value {
        json!({ "kind": "open-co-audit/manifest", "role": role.name(), "manifest": self.content })
    }

    fn in_date(&self, today: u64) -> Result<(), Refusal> {
        if today > self.last_day {
            return Err(Refusal::Expired(self.expires().into()));
        }
        Ok(())
    }

    /// Adds the signature of one party. The parties may sign in either order.
    pub fn sign(&mut self, role: Role, key: &SigningKey, today: u64) -> Result<(), Refusal> {
        self.in_date(today)?;
        let message =
            canonical(&self.statement(role)).expect("a checked manifest has a canonical form");
        let signature = hex(&key.sign(message.as_bytes()).to_bytes());
        self.signatures.insert(role.name().into(), signature.into());
        Ok(())
    }

    /// Valid means: signed by both parties, not expired, and not older than the manifest the caller already accepted.
    /// The keys and `held` come from outside the file. `today` counts days since 1970-01-01, UTC.
    pub fn check(&self, keys: &Keys, today: u64, held: Option<&Manifest>) -> Result<(), Refusal> {
        for role in Role::ALL {
            let signature = self.signatures.get(role.name()).and_then(Value::as_str);
            let key = match role {
                Role::Auditor => keys.auditor(),
                Role::Operator => keys.operator(),
            };
            if !signed_by(
                key,
                &self.statement(role),
                signature.ok_or(Refusal::Unsigned(role))?,
            ) {
                return Err(Refusal::Signature(role));
            }
        }
        self.in_date(today)?;
        match held {
            Some(held) if self.serial <= held.serial && !self.same_content(held) => {
                Err(Refusal::Replaced(held.serial))
            }
            _ => Ok(()),
        }
    }

    fn same_content(&self, other: &Manifest) -> bool {
        canonical(&self.content) == canonical(&other.content)
    }

    /// Every signed field that differs, one line each. Signatures are left out.
    pub fn changes(&self, newer: &Manifest) -> Vec<String> {
        let (old, new) = (leaves(&self.content), leaves(&newer.content));
        let names: BTreeSet<_> = old.keys().chain(new.keys()).collect();
        names
            .into_iter()
            .filter_map(|name| match (old.get(name), new.get(name)) {
                (Some(old), Some(new)) if old == new => None,
                (Some(old), Some(new)) => Some(format!("~ {name}: {old} -> {new}")),
                (Some(old), None) => Some(format!("- {name}: {old}")),
                (None, new) => new.map(|new| format!("+ {name}: {new}")),
            })
            .collect()
    }
}

/// The file form: indented, names in order, so that two parties who sign the same content write the same file.
impl fmt::Display for Manifest {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        let mut file = self.content.clone();
        if !self.signatures.is_empty() {
            file["signatures"] = self.signatures.clone().into();
        }
        writeln!(f, "{file:#}")
    }
}

fn object<'a>(value: &'a Value, what: &str) -> Result<&'a Map<String, Value>, String> {
    value.as_object().ok_or(format!("{what} is not an object"))
}

/// An unknown field could be a term one party believes in and the tools ignore.
fn exactly(fields: &Map<String, Value>, what: &str, names: &[&str]) -> Result<(), String> {
    if let Some(name) = fields.keys().find(|name| !names.contains(&name.as_str())) {
        return Err(format!("{what} has an unknown field {name:?}"));
    }
    match names.iter().find(|name| !fields.contains_key(**name)) {
        Some(name) => Err(format!("{what} lacks the field {name:?}")),
        None => Ok(()),
    }
}

fn whole(value: &Value, what: &str, least: i64, most: i64) -> Result<i64, String> {
    integer(value)
        .filter(|number| (least..=most).contains(number))
        .ok_or(format!("{what} is not a whole number in range"))
}

/// Names and SHA-256 hashes. Names are plain ASCII: people compare them by eye, and a terminal prints them.
fn approved(value: &Value, section: &str) -> Result<(), String> {
    for (name, hash) in object(value, section)? {
        if name.trim() != name || name.is_empty() || !name.bytes().all(|b| matches!(b, b' '..=b'~'))
        {
            return Err(format!(
                "{section} has a name that is not plain ASCII text: {name:?}"
            ));
        }
        if hash.as_str().and_then(unhex::<32>).is_none() {
            return Err(format!("{section}.{name} is not 64 lowercase hex digits"));
        }
    }
    Ok(())
}

fn leaves(content: &Value) -> BTreeMap<String, String> {
    let mut found = BTreeMap::new();
    for (section, value) in content.as_object().into_iter().flatten() {
        match value.as_object() {
            None => drop(found.insert(section.clone(), plain(value))),
            Some(fields) => found.extend(
                fields
                    .iter()
                    .map(|(name, value)| (format!("{section}.{name}"), plain(value))),
            ),
        }
    }
    found
}

/// 14 and 14.0 are the same number, and the signatures cover them as one.
fn plain(value: &Value) -> String {
    match value.as_str() {
        Some(text) => text.into(),
        None => canonical(value).unwrap_or_default(),
    }
}

/// Days since 1970-01-01, as a clock counts them. `None` if the calendar has no such day.
fn day(date: &str) -> Option<u64> {
    let shaped = date.len() == 10
        && date.bytes().enumerate().all(|(i, b)| match i {
            4 | 7 => b == b'-',
            _ => b.is_ascii_digit(),
        });
    if !shaped {
        return None;
    }
    let year: u64 = date[..4].parse().ok()?;
    let month: usize = date[5..7].parse().ok()?;
    let day: u64 = date[8..].parse().ok()?;
    let leap = |year: u64| u64::from(year % 4 == 0 && (year % 100 != 0 || year % 400 == 0));
    let months = [31, 28 + leap(year), 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    let before = months.get(..month.checked_sub(1)?)?;
    let real = year >= 1970 && (1..=*months.get(month - 1)?).contains(&day);
    let years: u64 = (1970..year).map(|year| 365 + leap(year)).sum();
    real.then(|| years + before.iter().sum::<u64>() + day - 1)
}

/// The day of a clock that counts seconds since 1970-01-01, UTC.
pub fn day_of(seconds: u64) -> u64 {
    seconds / SECONDS_PER_DAY
}
