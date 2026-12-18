use md5::{Digest, Md5};
use rand::Rng;
use serde::{Deserialize, Serialize};
use thiserror::Error;

const KEYRING_SERVICE: &str = "com.liquidsonic.app";
const KEYRING_USER: &str = "navidrome_credentials";

#[derive(Debug, Error)]
pub enum AuthError {
    #[error("Kimlik kasası hatası: {0}")]
    Keyring(String),
    #[error("Veri serileştirme hatası: {0}")]
    Serialization(#[from] serde_json::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Credentials {
    pub server_url: String,
    pub username: String,
    pub password: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedServerInfo {
    pub server_url: String,
    pub username: String,
}

impl Credentials {
    pub fn normalized_url(&self) -> String {
        self.server_url.trim().trim_end_matches('/').to_string()
    }

    pub fn to_public(&self) -> SavedServerInfo {
        SavedServerInfo {
            server_url: self.normalized_url(),
            username: self.username.clone(),
        }
    }
}

/// Generates a random salt and Subsonic token `t = md5(password + salt)`.
pub fn generate_subsonic_token(password: &str) -> (String, String) {
    let mut rng = rand::thread_rng();
    let salt_bytes: [u8; 8] = rng.gen();
    let salt: String = salt_bytes.iter().map(|b| format!("{:02x}", b)).collect();

    let mut hasher = Md5::new();
    hasher.update(password.as_bytes());
    hasher.update(salt.as_bytes());
    let digest = hasher.finalize();
    let token: String = digest.iter().map(|b| format!("{:02x}", b)).collect();

    (token, salt)
}

pub fn save_credentials(creds: &Credentials) -> Result<(), AuthError> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER)
        .map_err(|e| AuthError::Keyring(e.to_string()))?;
    let serialized = serde_json::to_string(creds)?;
    entry
        .set_password(&serialized)
        .map_err(|e| AuthError::Keyring(e.to_string()))?;
    Ok(())
}

pub fn load_credentials() -> Result<Option<Credentials>, AuthError> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER)
        .map_err(|e| AuthError::Keyring(e.to_string()))?;
    match entry.get_password() {
        Ok(json) => {
            let creds: Credentials = serde_json::from_str(&json)?;
            Ok(Some(creds))
        }
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(err) => Err(AuthError::Keyring(err.to_string())),
    }
}

pub fn clear_credentials() -> Result<(), AuthError> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER)
        .map_err(|e| AuthError::Keyring(e.to_string()))?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(err) => Err(AuthError::Keyring(err.to_string())),
    }
}
