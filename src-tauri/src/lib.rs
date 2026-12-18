mod audio;
mod auth;
mod commands;
mod discord;
mod subsonic;

use std::sync::Arc;

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager, WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Shortcut, ShortcutState};

use crate::audio::rodio_backend::RodioSymphoniaBackend;
use crate::commands::AppState;
use crate::discord::DiscordRpcManager;
use crate::subsonic::SubsonicClient;

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let toggle_i = MenuItem::with_id(app, "toggle_window", "LiquidSonic'i Göster / Gizle", true, None::<&str>)?;
    let play_i = MenuItem::with_id(app, "play_pause", "Oynat / Duraklat", true, None::<&str>)?;
    let next_i = MenuItem::with_id(app, "next_track", "Sonraki Şarkı", true, None::<&str>)?;
    let prev_i = MenuItem::with_id(app, "prev_track", "Önceki Şarkı", true, None::<&str>)?;
    let quit_i = MenuItem::with_id(app, "quit", "Çıkış", true, None::<&str>)?;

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
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            let audio_backend = Arc::new(RodioSymphoniaBackend::new(app.handle().clone()));
            let state = AppState {
                subsonic: SubsonicClient::new(),
                audio: audio_backend,
                discord: DiscordRpcManager::new(),
            };
            app.manage(state);

            if let Err(err) = setup_tray(app) {
                eprintln!("Sistem tepsisi başlatılamadı: {}", err);
            }
            setup_media_shortcuts(app);

            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::connect_server,
            commands::restore_session,
            commands::disconnect_server,
            commands::subsonic_ping,
            commands::subsonic_get_playlists,
            commands::subsonic_get_playlist,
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
            commands::subsonic_clear_cache,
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
        ])
        .run(tauri::generate_context!())
        .expect("LiquidSonic çalıştırılırken hata oluştu");
}
