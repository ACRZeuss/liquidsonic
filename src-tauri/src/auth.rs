use md5::{Digest, Md5};
use rand::Rng;
use serde::{Deserialize, Serialize};
use thiserror::Error;

#[cfg(desktop)]
const KEYRING_SERVICE: &str = "com.liquidsonic.app";
#[cfg(desktop)]
const KEYRING_USER: &str = "navidrome_credentials";

#[cfg(not(desktop))]
static MOBILE_STORE_DIR: std::sync::OnceLock<std::path::PathBuf> = std::sync::OnceLock::new();

#[cfg(not(desktop))]
pub fn init_mobile_store_dir(dir: std::path::PathBuf) {
    let _ = MOBILE_STORE_DIR.set(dir);
}

#[cfg(not(desktop))]
fn mobile_credentials_path() -> Result<std::path::PathBuf, AuthError> {
    let dir = MOBILE_STORE_DIR
        .get()
        .ok_or_else(|| AuthError::Keyring("Mobil veri dizini başlatılmadı".to_string()))?;
    std::fs::create_dir_all(dir).map_err(|e| AuthError::Keyring(e.to_string()))?;
    Ok(dir.join("credentials.json"))
}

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

#[cfg(desktop)]
pub fn save_credentials(creds: &Credentials) -> Result<(), AuthError> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER)
        .map_err(|e| AuthError::Keyring(e.to_string()))?;
    let serialized = serde_json::to_string(creds)?;
    entry
        .set_password(&serialized)
        .map_err(|e| AuthError::Keyring(e.to_string()))?;
    Ok(())
}

#[cfg(not(desktop))]
pub fn save_credentials(creds: &Credentials) -> Result<(), AuthError> {
    let path = mobile_credentials_path()?;
    let serialized = serde_json::to_string(creds)?;
    std::fs::write(path, serialized).map_err(|e| AuthError::Keyring(e.to_string()))?;
    Ok(())
}

#[cfg(desktop)]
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

#[cfg(not(desktop))]
pub fn load_credentials() -> Result<Option<Credentials>, AuthError> {
    let path = mobile_credentials_path()?;
    if !path.exists() {
        return Ok(None);
    }
    let json = std::fs::read_to_string(path).map_err(|e| AuthError::Keyring(e.to_string()))?;
    let creds: Credentials = serde_json::from_str(&json)?;
    Ok(Some(creds))
}

#[cfg(desktop)]
pub fn clear_credentials() -> Result<(), AuthError> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER)
        .map_err(|e| AuthError::Keyring(e.to_string()))?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(err) => Err(AuthError::Keyring(err.to_string())),
    }
}

#[cfg(not(desktop))]
pub fn clear_credentials() -> Result<(), AuthError> {
    let path = mobile_credentials_path()?;
    if path.exists() {
        std::fs::remove_file(path).map_err(|e| AuthError::Keyring(e.to_string()))?;
    }
    Ok(())
}
