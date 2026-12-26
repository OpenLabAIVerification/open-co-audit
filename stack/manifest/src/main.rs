//! `sign`, `check` and `diff` for manifests. See `docs/STACK.md`, section "Manifest".

use std::fs::File;
use std::io::{self, Write};
use std::process::ExitCode;
use std::time::{SystemTime, UNIX_EPOCH};
use std::{env, fs};

use ed25519_dalek::SigningKey;
use open_co_audit_evidence::{Keys, hex, unhex};
use open_co_audit_manifest::{Manifest, Role, day_of};

const USAGE: &str = "Usage:
  manifest sign <file> --as auditor|operator --key <file with 64 hex digits>
  manifest check <file> --auditor <public key> --operator <public key> [--held <the manifest you accepted last>]
  manifest diff <old file> <new file>";

/// An exit code and what to print. 1: the manifest is refused, or two manifests differ. 2: nothing was decided.
type Outcome = (u8, String);

fn main() -> ExitCode {
    let args: Vec<String> = env::args().skip(1).collect();
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    let code = match run(&args) {
        Ok((code, message)) => {
            println!("{message}");
            code
        }
        Err((code, message)) => {
            eprintln!("{message}");
            code
        }
    };
    ExitCode::from(code)
}

fn run(args: &[&str]) -> Result<Outcome, Outcome> {
    match args {
        ["sign", file, options @ ..] => {
            let [role, key] = named(options, ["--as", "--key"])?;
            let message = sign(file, role.ok_or_else(usage)?, key.ok_or_else(usage)?)?;
            Ok((0, message))
        }
        ["check", file, options @ ..] => {
            let [auditor, operator, held] = named(options, ["--auditor", "--operator", "--held"])?;
            let (auditor, operator) = (auditor.ok_or_else(usage)?, operator.ok_or_else(usage)?);
            Ok((0, check(file, auditor, operator, held)?))
        }
        ["diff", old, new] => {
            let changes = read(old, 2)?.changes(&read(new, 2)?);
            Ok(if changes.is_empty() {
                (0, "Same content. Signatures were not compared.".into())
            } else {
                (1, changes.join("\n"))
            })
        }
        _ => Err(usage()),
    }
}

fn usage() -> Outcome {
    (2, USAGE.into())
}

/// Reads `--name value` pairs. Refuses an unknown name and a repeated one.
fn named<'a, const N: usize>(
    options: &[&'a str],
    names: [&str; N],
) -> Result<[Option<&'a str>; N], Outcome> {
    let mut values = [None; N];
    for pair in options.chunks(2) {
        let (&[name, value], Some(at)) = (pair, names.iter().position(|name| *name == pair[0]))
        else {
            return Err(usage());
        };
        if values[at].replace(value).is_some() {
            return Err((2, format!("{name} is given twice")));
        }
    }
    Ok(values)
}

fn text(file: &str) -> Result<String, Outcome> {
    fs::read_to_string(file).map_err(|error| (2, format!("{file}: {error}")))
}

fn read(file: &str, code: u8) -> Result<Manifest, Outcome> {
    Manifest::read(&text(file)?).map_err(|reason| (code, format!("Refused: {file}: {reason}")))
}

fn today() -> Result<u64, Outcome> {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| (2, "The clock of this machine is before 1970".into()))?;
    Ok(day_of(now.as_secs()))
}

/// Writes a new file, then puts it in place of the old one. The old one may hold the only copy of a signature.
fn replace(file: &str, text: &str) -> Result<(), Outcome> {
    let temporary = format!("{file}.tmp");
    let failed = |error: io::Error| (2, format!("{file} is unchanged. {temporary}: {error}"));
    let mut new = File::create_new(&temporary).map_err(failed)?;
    let written = new.write_all(text.as_bytes()).and_then(|()| new.sync_all());
    drop(new);
    written
        .and_then(|()| fs::rename(&temporary, file))
        .map_err(|error| {
            // Best effort. The next signature names the file if it is still there.
            let _ = fs::remove_file(&temporary);
            failed(error)
        })
}

fn sign(file: &str, role: &str, key_file: &str) -> Result<String, Outcome> {
    let role = Role::ALL
        .into_iter()
        .find(|r| r.name() == role)
        .ok_or_else(usage)?;
    let secret = unhex::<32>(text(key_file)?.trim()).ok_or((
        2,
        format!("{key_file} does not hold 64 lowercase hex digits"),
    ))?;
    let key = SigningKey::from_bytes(&secret);
    let mut manifest = read(file, 1)?;
    manifest
        .sign(role, &key, today()?)
        .map_err(|refusal| (1, format!("Refused: {file}: {refusal}")))?;
    replace(file, &manifest.to_string())?;
    Ok(format!(
        "Signed manifest {} as {}, public key {}. It is valid once both parties have signed, through {}.",
        manifest.serial(),
        role.name(),
        hex(key.verifying_key().as_bytes()),
        manifest.expires(),
    ))
}

fn check(file: &str, auditor: &str, operator: &str, held: Option<&str>) -> Result<String, Outcome> {
    let keys = Keys::new(auditor, operator).ok_or((
        2,
        "--auditor and --operator are not two different Ed25519 public keys in lowercase hex"
            .into(),
    ))?;
    let held = held.map(|held| read(held, 2)).transpose()?;
    let manifest = read(file, 1)?;
    manifest
        .check(&keys, today()?, held.as_ref())
        .map_err(|refusal| (1, format!("Refused: {file}: {refusal}")))?;
    let mut message = format!(
        "Valid: both parties signed manifest {}, through {}.",
        manifest.serial(),
        manifest.expires()
    );
    if held.is_none() {
        message += "\nNot compared with an earlier one. To refuse an old manifest, pass the last you accepted with --held.";
    }
    Ok(message)
}
