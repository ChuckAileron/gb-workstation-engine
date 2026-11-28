#ifndef GBFW_SCENE_H
#define GBFW_SCENE_H

#ifndef GB_SCENE_STACK_CAPACITY
#define GB_SCENE_STACK_CAPACITY 4
#endif

typedef struct {
    void (*on_enter)(void);
    void (*on_update)(void);
    void (*on_render)(void);
    void (*on_exit)(void);
} GB_Scene;

/* Replaces the active scene and clears any scenes below it. */
unsigned char gb_scene_change(const GB_Scene *scene);
/* Pushes a scene without exiting the current one. */
unsigned char gb_scene_push(const GB_Scene *scene);
/* Exits the active scene and resumes the scene below it. */
unsigned char gb_scene_pop(void);
void gb_scene_update(void);
void gb_scene_render(void);
void gb_scene_reset(void);
unsigned char gb_scene_count(void);
const GB_Scene *gb_scene_current(void);

#endif
