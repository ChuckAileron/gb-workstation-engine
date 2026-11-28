#include <gbfw/gb_game.h>

static GB_GameCallbacks current_callbacks;
static unsigned char running;

void gb_game_start(const GB_GameCallbacks *callbacks) {
    if (callbacks == 0) return;
    current_callbacks = *callbacks;
    running = 1;
    if (current_callbacks.init != 0) current_callbacks.init();
}

void gb_game_stop(void) {
    if (!running) return;
    running = 0;
    if (current_callbacks.shutdown != 0) current_callbacks.shutdown();
}

void gb_game_tick(void) {
    if (!running) return;
    if (current_callbacks.update != 0) current_callbacks.update();
    if (current_callbacks.render != 0) current_callbacks.render();
}

void gb_game_init(void) { running = 0; }
unsigned char gb_game_is_running(void) { return running; }
