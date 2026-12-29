mod audio;
mod auth;
mod commands;
mod discord;
mod lyrics_index;
mod media_controls;
mod subsonic;

use std::sync::Arc;

use tauri::Manager;
#[cfg(desktop)]
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, WindowEvent,
};
#[cfg(desktop)]
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Shortcut, ShortcutState};

#[cfg(not(desktop))]
use crate::audio::NoopAudioBackend;
#[cfg(desktop)]
use crate::audio::rodio_backend::RodioSymphoniaBackend;
use crate::commands::AppState;
use crate::discord::DiscordRpcManager;
use crate::lyrics_index::LyricsIndexManager;
use crate::media_controls::OsMediaManager;
use crate::subsonic::SubsonicClient;

#[cfg(desktop)]
fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let toggle_i = MenuItem::with_id(app, "toggle_window", "Show / Hide LiquidSonic", true, None::<&str>)?;
    let play_i = MenuItem::with_id(app, "play_pause", "Play / Pause", true, None::<&str>)?;
    let next_i = MenuItem::with_id(app, "next_track", "Next Track", true, None::<&str>)?;
    let prev_i = MenuItem::with_id(app, "prev_track", "Previous Track", true, None::<&str>)?;
    let quit_i = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;

    let menu = Menu::with_items(app, &[&toggle_i, &play_i, &next_i, &prev_i, &quit_i])?;

    let mut builder = TrayIconBuilder::with_id("liquidsonic-tray")
        .menu(&menu)
        .tooltip("LiquidSonic — Navidrome / Subsonic")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "toggle_window" => {
                if let Some(window) = app.get_webview_window("main") {
                    if window.is_visible().unwrap_or(false) {
                        let _ = window.hide();
                    } else {
                        let _ = window.show();
                        let _ = window.unminimize();
                        let _ = window.set_focus();
                    }
                }
            }
            "play_pause" => {
                let _ = app.emit("media://play-pause", ());
            }
            "next_track" => {
                let _ = app.emit("media://next", ());
            }
            "prev_track" => {
                let _ = app.emit("media://previous", ());
            }
            "quit" => {
                if let Some(state) = app.try_state::<AppState>() {
                    state.discord.clear();
                    state.os_media.clear();
                }
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}

#[cfg(desktop)]
fn setup_media_shortcuts(app: &tauri::App) {
    let play_pause = Shortcut::new(None, Code::MediaPlayPause);
    let next_track = Shortcut::new(None, Code::MediaTrackNext);
    let prev_track = Shortcut::new(None, Code::MediaTrackPrevious);

    let gs = app.global_shortcut();
    let _ = gs.on_shortcut(play_pause, |app_handle, _shortcut, event| {
        if event.state == ShortcutState::Pressed {
            let _ = app_handle.emit("media://play-pause", ());
        }
    });
    let _ = gs.on_shortcut(next_track, |app_handle, _shortcut, event| {
        if event.state == ShortcutState::Pressed {
            let _ = app_handle.emit("media://next", ());
        }
    });
    let _ = gs.on_shortcut(prev_track, |app_handle, _shortcut, event| {
        if event.state == ShortcutState::Pressed {
            let _ = app_handle.emit("media://previous", ());
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_global_shortcut::Builder::new().build());

    let builder = builder.setup(|app| {
        let app_data_dir = app.path().app_data_dir().ok();

        #[cfg(not(desktop))]
        if let Some(dir) = app_data_dir.clone() {
            auth::init_mobile_store_dir(dir);
        }

        #[cfg(target_os = "windows")]
        let hwnd = app
            .get_webview_window("main")
            .and_then(|w| w.hwnd().ok())
            .map(|h| h.0 as *mut std::ffi::c_void);
        #[cfg(not(target_os = "windows"))]
        let hwnd: Option<*mut std::ffi::c_void> = None;

        #[cfg(desktop)]
        let audio_backend: Arc<dyn crate::audio::AudioBackend> =
            Arc::new(RodioSymphoniaBackend::new(app.handle().clone()));
        #[cfg(not(desktop))]
        let audio_backend: Arc<dyn crate::audio::AudioBackend> = Arc::new(NoopAudioBackend::new());

        let state = AppState {
            subsonic: SubsonicClient::new(),
            audio: audio_backend,
            discord: DiscordRpcManager::new(),
            os_media: OsMediaManager::new(app.handle().clone(), hwnd),
            lyrics_index: LyricsIndexManager::new(app_data_dir),
        };
        app.manage(state);

        #[cfg(desktop)]
        {
            if let Err(err) = setup_tray(app) {
                eprintln!("Sistem tepsisi başlatılamadı: {}", err);
            }
            setup_media_shortcuts(app);
        }

        Ok(())
    });

    #[cfg(desktop)]
    let builder = builder.on_window_event(|window, event| {
        if window.label() == "main" {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        }
    });

    builder
        .invoke_handler(tauri::generate_handler![
            commands::connect_server,
            commands::restore_session,
            commands::disconnect_server,
            commands::subsonic_ping,
            commands::subsonic_get_playlists,
            commands::subsonic_get_playlist,
            commands::subsonic_create_playlist,
            commands::subsonic_add_songs_to_playlist,
            commands::subsonic_remove_song_from_playlist,
            commands::subsonic_delete_playlist,
            commands::subsonic_get_album_list2,
            commands::subsonic_get_all_albums,
            commands::subsonic_get_artists,
            commands::subsonic_get_artist_albums,
            commands::subsonic_get_all_songs,
            commands::subsonic_get_album,
            commands::subsonic_get_cover_art,
            commands::subsonic_search3,
            commands::subsonic_get_lyrics,
            commands::subsonic_get_structured_lyrics,
            commands::lyrics_index_status,
            commands::lyrics_index_start,
            commands::lyrics_index_stop,
            commands::lyrics_search,
            commands::subsonic_clear_cache,
            commands::subsonic_scrobble,
            commands::subsonic_get_stream_url,
            commands::get_platform_info,
            commands::audio_play_track,
            commands::audio_preload_track,
            commands::audio_pause,
            commands::audio_resume,
            commands::audio_stop,
            commands::audio_seek,
            commands::audio_set_volume,
            commands::audio_status,
            commands::discord_configure,
            commands::discord_update_presence,
            commands::discord_clear_presence,
            commands::discord_status,
            commands::media_update_controls,
            commands::media_clear_controls,
        ])
        .run(tauri::generate_context!())
        .expect("LiquidSonic başlatılırken hata oluştu");
}
