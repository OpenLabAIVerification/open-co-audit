//! The vectors that `packages/evidence/src/heads.test.ts` runs too.

use open_co_audit_evidence::{Fault, Keys, canonical, parse, verify, verify_signed};
use serde_json::Value;

fn vectors() -> Value {
    parse(include_str!("../../../packages/evidence/vectors.json")).unwrap()
}

fn list(value: &Value) -> &Vec<Value> {
    value.as_array().unwrap()
}

fn text(value: &Value) -> &str {
    value.as_str().unwrap()
}

#[test]
fn canonical_form() {
    for case in list(&vectors()["canonical"]) {
        let parsed = parse(text(&case["json"])).ok();
        let written = parsed.as_ref().and_then(canonical);
        assert_eq!(
            written.as_deref(),
            case["canonical"].as_str(),
            "{}",
            case["name"]
        );
    }
}

#[test]
fn files() {
    for case in list(&vectors()["files"]) {
        let accepted = parse(text(&case["json"])).is_ok();
        assert_eq!(
            Some(accepted),
            case["accepted"].as_bool(),
            "{}",
            case["name"]
        );
    }
}

#[test]
fn chains() {
    let logs = &vectors()["logs"];
    let honest = list(&logs["honest"]);
    assert_eq!(verify(honest).as_deref(), Ok(text(&honest[3]["hash"])));
    assert!(verify(list(&logs["rebuilt"])).is_ok());
    assert_eq!(verify(list(&logs["edited"])), Err(2));
}

#[test]
fn unsound_keys_are_refused() {
    let vectors = vectors();
    let (auditor, operator) = (
        text(&vectors["keys"]["auditor"]["public"]),
        text(&vectors["keys"]["operator"]["public"]),
    );
    assert!(Keys::new(auditor, operator).is_some());
    assert!(Keys::new(auditor, auditor).is_none());
    for (name, key) in vectors["refusedKeys"].as_object().unwrap() {
        assert!(Keys::new(text(key), operator).is_none(), "{name}");
        assert!(Keys::new(auditor, text(key)).is_none(), "{name}");
    }
}

#[test]
fn signed_heads() {
    let vectors = vectors();
    let key = |party: &str| text(&vectors["keys"][party]["public"]);
    let keys = Keys::new(key("auditor"), key("operator")).unwrap();
    for case in list(&vectors["signed"]) {
        let log = list(&vectors["logs"][text(&case["log"])]);
        let records = case["records"].as_u64().map_or(log.len(), |n| n as usize);
        let heads: Vec<_> = list(&case["heads"])
            .iter()
            .map(|id| vectors["heads"][text(id)].clone())
            .collect();
        let expected = match case["fault"].as_str() {
            None => Ok(case["covered"].as_u64().unwrap() as usize),
            Some("chain") => Err(Fault::Chain),
            Some("unsigned") => Err(Fault::Unsigned),
            Some("malformed") => Err(Fault::Malformed),
            Some("auditor") => Err(Fault::Auditor),
            Some("operator") => Err(Fault::Operator),
            Some("truncated") => Err(Fault::Truncated),
            Some("rewritten") => Err(Fault::Rewritten),
            Some(other) => panic!("unknown fault {other}"),
        };
        assert_eq!(
            verify_signed(&log[..records], &heads, &keys),
            expected,
            "{}",
            case["name"]
        );
    }
}
