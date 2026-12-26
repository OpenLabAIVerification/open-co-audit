//! Runs the program itself: exit codes, files and messages.

use std::fs;
use std::path::PathBuf;
use std::process::Command;

const EXAMPLE: &str = include_str!("../example.json");
/// The public key of `operator.key`.
const OPERATOR: &str = "8139770ea87d175f56a35466c34c7ecccb8d8a91b4ee37a25df60f5b8fc9b394";

/// A folder of its own for each test. Commands run inside it.
struct Desk(PathBuf);

impl Desk {
    fn new(name: &str) -> Self {
        let folder = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(name);
        fs::create_dir_all(&folder).unwrap();
        let desk = Desk(folder);
        // The example expires one day. These tests use the real clock.
        desk.write("new.json", &EXAMPLE.replace("2030-12-31", "9999-12-31"));
        desk.write("auditor.key", &format!("{}\n", "01".repeat(32)));
        desk.write("operator.key", &"02".repeat(32));
        desk
    }

    fn write(&self, file: &str, text: &str) {
        fs::write(self.0.join(file), text).unwrap();
    }

    fn read(&self, file: &str) -> String {
        fs::read_to_string(self.0.join(file)).unwrap()
    }

    /// The exit code, and everything printed.
    fn run(&self, args: &[&str]) -> (i32, String) {
        let output = Command::new(env!("CARGO_BIN_EXE_manifest"))
            .args(args)
            .current_dir(&self.0)
            .output()
            .unwrap();
        let printed = [output.stdout, output.stderr].concat();
        (
            output.status.code().unwrap(),
            String::from_utf8(printed).unwrap(),
        )
    }

    /// Signs, and gives the public key the program names.
    fn sign(&self, file: &str, role: &str) -> String {
        let (code, printed) =
            self.run(&["sign", file, "--as", role, "--key", &format!("{role}.key")]);
        assert_eq!(code, 0, "{printed}");
        printed.split("public key ").nth(1).unwrap()[..64].into()
    }
}

#[test]
fn sign_then_check() {
    let desk = Desk::new("sign_then_check");
    let auditor = desk.sign("new.json", "auditor");
    let check = [
        "check",
        "new.json",
        "--operator",
        OPERATOR,
        "--auditor",
        &auditor,
    ];

    let (code, printed) = desk.run(&check);
    assert_eq!(code, 1);
    assert!(
        printed.contains("the operator has not signed it"),
        "{printed}"
    );

    assert_eq!(desk.sign("new.json", "operator"), OPERATOR);
    let (code, printed) = desk.run(&check);
    assert_eq!(code, 0, "{printed}");
    assert!(printed.contains("--held"), "{printed}");

    desk.write(
        "held.json",
        &desk
            .read("new.json")
            .replace("\"serial\": 1", "\"serial\": 2"),
    );
    let (code, printed) = desk.run(&[&check[..], &["--held", "held.json"]].concat());
    assert_eq!(code, 1);
    assert!(printed.contains("you already hold manifest 2"), "{printed}");
}

#[test]
fn a_refused_manifest_is_left_as_it_was() {
    let desk = Desk::new("a_refused_manifest_is_left_as_it_was");
    for (from, to, reason) in [
        (
            "9999-12-31",
            "2020-12-31",
            "it expired at the end of 2020-12-31",
        ),
        ("\"v\"", "\"note\": 1, \"v\"", "unknown field \"note\""),
    ] {
        let bad = EXAMPLE
            .replace("2030-12-31", "9999-12-31")
            .replace(from, to);
        desk.write("bad.json", &bad);
        let (code, printed) = desk.run(&[
            "sign",
            "bad.json",
            "--as",
            "auditor",
            "--key",
            "auditor.key",
        ]);
        assert_eq!(code, 1);
        assert!(printed.contains(reason), "{printed}");
        assert_eq!(desk.read("bad.json"), bad);
    }
}

#[test]
fn a_failed_write_keeps_the_first_signature() {
    let desk = Desk::new("a_failed_write_keeps_the_first_signature");
    desk.sign("new.json", "auditor");
    let before = desk.read("new.json");
    assert!(before.contains("signatures"));

    // A folder sits where the new file goes, so the write fails on every system.
    let blocked = desk.0.join("new.json.tmp");
    assert!(!blocked.exists());
    fs::create_dir(&blocked).unwrap();
    let (code, printed) = desk.run(&[
        "sign",
        "new.json",
        "--as",
        "operator",
        "--key",
        "operator.key",
    ]);
    fs::remove_dir(&blocked).unwrap();
    assert_eq!(code, 2);
    assert!(printed.contains("new.json is unchanged"), "{printed}");
    assert_eq!(desk.read("new.json"), before);
}

#[test]
fn diff_exits_like_diff() {
    let desk = Desk::new("diff_exits_like_diff");
    desk.write(
        "old.json",
        &desk
            .read("new.json")
            .replace("\"serial\": 1,", "\"serial\": 7,"),
    );
    assert_eq!(desk.run(&["diff", "new.json", "new.json"]).0, 0);
    assert_eq!(
        desk.run(&["diff", "old.json", "new.json"]),
        (1, "~ serial: 7 -> 1\n".into())
    );
    assert_eq!(desk.run(&["diff", "auditor.key", "new.json"]).0, 2);
}

#[test]
fn a_wrong_command_decides_nothing() {
    let desk = Desk::new("a_wrong_command_decides_nothing");
    let key = desk.sign("new.json", "auditor");
    for args in [
        &[][..],
        &["check", "new.json"],
        &["check", "new.json", "--auditor", &key],
        &["check", "new.json", "--auditor", &key, "--operator", &key],
        &["check", "new.json", "--auditor", &key, "--operator"],
        &["check", "new.json", "--auditor", &key, "--auditor", &key],
        &[
            "check",
            "missing.json",
            "--auditor",
            &key,
            "--operator",
            OPERATOR,
        ],
        &[
            "sign",
            "new.json",
            "--as",
            "witness",
            "--key",
            "auditor.key",
        ],
        &["sign", "new.json", "--as", "auditor", "--key", "new.json"],
        &[
            "sign",
            "new.json",
            "--as",
            "auditor",
            "--key",
            "auditor.key",
            "--force",
            "yes",
        ],
        &["diff", "new.json"],
    ] {
        let (code, printed) = desk.run(args);
        assert_eq!(code, 2, "{args:?}: {printed}");
    }
}
