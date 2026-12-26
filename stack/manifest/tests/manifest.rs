use ed25519_dalek::{Signer, SigningKey};
use open_co_audit_evidence::{Keys, canonical, hex};
use open_co_audit_manifest::{Manifest, Refusal, Role, day_of};
use serde_json::{Value, json};

const EXAMPLE: &str = include_str!("../example.json");
/// 2030-12-31T23:59:59Z, the last second of the example.
const LAST_SECOND: u64 = 1_924_991_999;

fn secret(role: Role) -> SigningKey {
    SigningKey::from_bytes(&[role as u8 + 1; 32])
}

fn public(role: Role) -> String {
    hex(secret(role).verifying_key().as_bytes())
}

fn keys() -> Keys {
    Keys::new(&public(Role::Auditor), &public(Role::Operator)).unwrap()
}

fn today() -> u64 {
    day_of(LAST_SECOND)
}

/// The example with some fields replaced. A path is `serial` or `terms/teardowns`.
fn with(changes: &[(&str, Value)]) -> String {
    let mut file: Value = serde_json::from_str(EXAMPLE).unwrap();
    for (path, value) in changes {
        let (parent, name) = path.rsplit_once('/').unwrap_or(("", path));
        let parent = if parent.is_empty() {
            String::new()
        } else {
            format!("/{parent}")
        };
        file.pointer_mut(&parent).unwrap()[name] = value.clone();
    }
    file.to_string()
}

fn read(text: &str) -> Manifest {
    Manifest::read(text).unwrap()
}

fn signed(text: &str, roles: &[Role]) -> Manifest {
    let mut manifest = read(text);
    for role in roles {
        manifest.sign(*role, &secret(*role), today()).unwrap();
    }
    manifest
}

/// Reads the file again after an edit, signatures included.
fn edited(manifest: &Manifest, edit: impl Fn(&mut Value)) -> Manifest {
    let mut file: Value = serde_json::from_str(&manifest.to_string()).unwrap();
    edit(&mut file);
    read(&file.to_string())
}

#[test]
fn both_signatures_make_it_valid_in_either_order() {
    let one = signed(EXAMPLE, &[Role::Auditor, Role::Operator]);
    let other = signed(EXAMPLE, &[Role::Operator, Role::Auditor]);
    assert_eq!(one.check(&keys(), today(), None), Ok(()));
    assert_eq!(one.to_string(), other.to_string());
    assert_eq!(read(&one.to_string()).check(&keys(), today(), None), Ok(()));
}

#[test]
fn one_signature_is_refused() {
    let unsigned = |roles: &[Role]| signed(EXAMPLE, roles).check(&keys(), today(), None);
    assert_eq!(unsigned(&[]), Err(Refusal::Unsigned(Role::Auditor)));
    assert_eq!(
        unsigned(&[Role::Auditor]),
        Err(Refusal::Unsigned(Role::Operator))
    );
    assert_eq!(
        unsigned(&[Role::Operator]),
        Err(Refusal::Unsigned(Role::Auditor))
    );
}

#[test]
fn a_signature_covers_the_content_the_role_and_the_key() {
    let both = signed(EXAMPLE, &Role::ALL);
    let refused = |manifest: &Manifest| manifest.check(&keys(), today(), None);

    let changed = edited(&both, |file| file["terms"]["teardowns"] = 7.into());
    assert_eq!(refused(&changed), Err(Refusal::Signature(Role::Auditor)));

    let resigned = |role: Role| {
        let mut manifest = changed.clone();
        manifest.sign(role, &secret(role), today()).unwrap();
        manifest
    };
    assert_eq!(
        refused(&resigned(Role::Auditor)),
        Err(Refusal::Signature(Role::Operator))
    );
    assert_eq!(
        refused(&resigned(Role::Operator)),
        Err(Refusal::Signature(Role::Auditor))
    );

    let copied = edited(&both, |file| {
        file["signatures"]["operator"] = file["signatures"]["auditor"].clone();
    });
    assert_eq!(refused(&copied), Err(Refusal::Signature(Role::Operator)));

    let swapped = Keys::new(&public(Role::Operator), &public(Role::Auditor)).unwrap();
    assert_eq!(
        both.check(&swapped, today(), None),
        Err(Refusal::Signature(Role::Auditor))
    );

    let mut alone = read(EXAMPLE);
    for role in Role::ALL {
        alone.sign(role, &secret(Role::Operator), today()).unwrap();
    }
    assert_eq!(refused(&alone), Err(Refusal::Signature(Role::Auditor)));
}

/// Builds the signatures from the text of `docs/STACK.md`, without the code under test.
#[test]
fn the_signed_text_is_the_specified_one() {
    let signed_as = |kind: &str, auditor: &str, operator: &str| {
        let content: Value = serde_json::from_str(EXAMPLE).unwrap();
        let signature = |role: Role, name: &str| {
            let text =
                canonical(&json!({ "kind": kind, "role": name, "manifest": content })).unwrap();
            hex(&secret(role).sign(text.as_bytes()).to_bytes())
        };
        let signatures = json!({
            "auditor": signature(Role::Auditor, auditor),
            "operator": signature(Role::Operator, operator),
        });
        read(&with(&[("signatures", signatures)])).check(&keys(), today(), None)
    };
    let kind = "open-co-audit/manifest";
    assert_eq!(signed_as(kind, "auditor", "operator"), Ok(()));
    assert_eq!(
        signed_as(kind, "operator", "operator"),
        Err(Refusal::Signature(Role::Auditor))
    );
    assert_eq!(
        signed_as(kind, "auditor", "auditor"),
        Err(Refusal::Signature(Role::Operator))
    );
    let other = signed_as("open-co-audit/evidence-head", "auditor", "operator");
    assert_eq!(other, Err(Refusal::Signature(Role::Auditor)));
}

#[test]
fn an_expired_manifest_is_refused() {
    let both = signed(EXAMPLE, &Role::ALL);
    assert_eq!(both.check(&keys(), day_of(LAST_SECOND), None), Ok(()));
    let expired = Err(Refusal::Expired("2030-12-31".into()));
    assert_eq!(both.check(&keys(), day_of(LAST_SECOND + 1), None), expired);
    assert_eq!(
        read(EXAMPLE).sign(
            Role::Auditor,
            &secret(Role::Auditor),
            day_of(LAST_SECOND + 1)
        ),
        expired
    );
}

#[test]
fn a_replaced_manifest_is_refused() {
    let serial = |serial: i64| signed(&with(&[("serial", serial.into())]), &Role::ALL);
    let check = |new: &Manifest, held: &Manifest| new.check(&keys(), today(), Some(held));
    assert_eq!(check(&serial(3), &serial(2)), Ok(()));
    assert_eq!(check(&serial(2), &serial(2)), Ok(()));
    assert_eq!(check(&serial(1), &serial(2)), Err(Refusal::Replaced(2)));

    let twin = signed(
        &with(&[("serial", 2.into()), ("terms/teardowns", 7.into())]),
        &Role::ALL,
    );
    assert_eq!(check(&twin, &serial(2)), Err(Refusal::Replaced(2)));
}

#[test]
fn an_unknown_field_is_refused() {
    for path in ["note", "keys/note", "terms/note", "signatures"] {
        let value = if path == "signatures" {
            json!({ "note": "0".repeat(128) })
        } else {
            json!(1)
        };
        let error = Manifest::read(&with(&[(path, value)])).unwrap_err();
        assert!(error.contains("unknown field \"note\""), "{path}: {error}");
    }
}

#[test]
fn a_missing_field_is_refused() {
    let example: Value = serde_json::from_str(EXAMPLE).unwrap();
    for (section, value) in example.as_object().unwrap() {
        let mut file = example.clone();
        file.as_object_mut().unwrap().remove(section);
        assert!(
            Manifest::read(&file.to_string())
                .unwrap_err()
                .contains(section)
        );
        if !["keys", "terms"].contains(&section.as_str()) {
            continue;
        }
        for name in value.as_object().unwrap().keys() {
            let mut file = example.clone();
            file[section].as_object_mut().unwrap().remove(name);
            assert!(
                Manifest::read(&file.to_string())
                    .unwrap_err()
                    .contains(name)
            );
        }
    }
}

#[test]
fn a_value_in_another_form_is_refused() {
    let hash = "a".repeat(64);
    let auditor: Value = serde_json::from_str::<Value>(EXAMPLE).unwrap()["keys"]["auditor"].clone();
    for (path, value) in [
        ("v", json!(2)),
        ("serial", json!(0)),
        ("serial", json!(1.5)),
        ("serial", json!("1")),
        ("serial", json!(9_007_199_254_740_992_i64)),
        ("expires", json!(1_924_991_999)),
        ("expires", json!("2030-02-29")),
        ("expires", json!("2030-13-01")),
        ("expires", json!("2030-00-10")),
        ("expires", json!("2030-01-00")),
        ("expires", json!("2030-1-1")),
        ("expires", json!("+030-01-01")),
        ("expires", json!("2030-12-31T00:00:00Z")),
        ("keys", json!([])),
        ("keys/auditor", json!("0".repeat(64))),
        ("keys/operator", auditor),
        ("images", json!([hash])),
        ("images", json!({ "node": hash.to_uppercase() })),
        ("images", json!({ "node": &hash[1..] })),
        ("weights", json!({ "": hash })),
        ("weights", json!({ " model": hash })),
        ("firmware", json!({ "n\u{43e}de": hash })),
        ("firmware", json!({ "node\u{1b}[2K": hash })),
        ("terms/reimageDays", json!(0)),
        ("terms/exemptPercent", json!(101)),
        ("terms/teardowns", json!(-1)),
        ("terms/exportBytesPerDay", json!(null)),
        ("signatures", json!([])),
        ("signatures", json!({ "auditor": hash })),
    ] {
        let read = Manifest::read(&with(&[(path, value.clone())]));
        assert!(read.is_err(), "{path} = {value}");
    }
    assert!(Manifest::read("[]").is_err());
    let twice = EXAMPLE.replacen("\"serial\": 1,", "\"serial\": 1, \"serial\": 2,", 1);
    assert!(Manifest::read(&twice).unwrap_err().contains("twice"));
}

#[test]
fn days_follow_the_calendar() {
    // Seconds from `date -u -d <date> +%s`.
    for (date, midnight) in [
        ("1970-01-01", 0),
        ("2000-02-29", 951_782_400),
        ("2028-02-29", 1_835_395_200),
        ("2028-03-01", 1_835_481_600),
        ("2100-03-01", 4_107_542_400),
    ] {
        let mut manifest = read(&with(&[("expires", date.into())]));
        let mut sign = |second| {
            manifest
                .sign(Role::Auditor, &secret(Role::Auditor), day_of(second))
                .is_ok()
        };
        assert!(sign(midnight + 86_399), "{date}");
        assert!(!sign(midnight + 86_400), "{date}");
    }
    assert!(Manifest::read(&with(&[("expires", "2100-02-29".into())])).is_err());
}

#[test]
fn a_diff_shows_every_signed_field() {
    let old = read(EXAMPLE);
    assert!(old.changes(&signed(EXAMPLE, &Role::ALL)).is_empty());
    assert!(
        old.changes(&read(&with(&[("serial", json!(1.0))])))
            .is_empty()
    );

    let (one, two) = ("a".repeat(64), "2".repeat(64));
    for (path, value, line) in [
        ("serial", json!(2), "~ serial: 1 -> 2".to_string()),
        (
            "expires",
            json!("2031-01-31"),
            "~ expires: 2030-12-31 -> 2031-01-31".into(),
        ),
        (
            "images/new node",
            json!(one),
            format!("+ images.new node: {one}"),
        ),
        (
            "weights",
            json!({}),
            format!("- weights.invented open model: {two}"),
        ),
        (
            "firmware/invented GPU 1.0.0",
            json!(one),
            format!("~ firmware.invented GPU 1.0.0: {} -> {one}", "3".repeat(64)),
        ),
        (
            "terms/reimageDays",
            json!(7),
            "~ terms.reimageDays: 14 -> 7".into(),
        ),
        (
            "terms/exemptPercent",
            json!(2),
            "~ terms.exemptPercent: 1 -> 2".into(),
        ),
        (
            "terms/teardowns",
            json!(0),
            "~ terms.teardowns: 6 -> 0".into(),
        ),
        (
            "terms/exportBytesPerDay",
            json!(5),
            "~ terms.exportBytesPerDay: 1000000 -> 5".into(),
        ),
    ] {
        assert_eq!(old.changes(&read(&with(&[(path, value)]))), [line]);
    }
    let key = public(Role::Auditor);
    let changes = old.changes(&read(&with(&[("keys/auditor", key.as_str().into())])));
    assert!(
        changes.len() == 1
            && changes[0].starts_with("~ keys.auditor: ")
            && changes[0].ends_with(&key)
    );
}
