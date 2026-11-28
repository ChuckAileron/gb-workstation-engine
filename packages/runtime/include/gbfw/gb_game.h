#ifndef GBFW_GAME_H
#define GBFW_GAME_H

typedef struct {
    void (*init)(void);
    void (*update)(void);
    void (*render)(void);
    void (*shutdown)(void);
} GB_GameCallbacks;

void gb_game_start(const GB_GameCallbacks *callbacks);
void gb_game_stop(void);
void gb_game_tick(void);
void gb_game_init(void);
unsigned char gb_game_is_running(void);

#endif
