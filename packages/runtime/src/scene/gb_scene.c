#include <gbfw/gb_scene.h>

#if GB_SCENE_STACK_CAPACITY < 1 || GB_SCENE_STACK_CAPACITY > 255
#error "GB_SCENE_STACK_CAPACITY must be between 1 and 255"
#endif

static const GB_Scene *scene_stack[GB_SCENE_STACK_CAPACITY];
static unsigned char scene_depth;

unsigned char gb_scene_change(const GB_Scene *scene) {
    if (scene == 0) return 0;
    if (scene_depth != 0 && scene_stack[scene_depth - 1]->on_exit != 0) {
        scene_stack[scene_depth - 1]->on_exit();
    }
    scene_depth = 0;
    scene_stack[scene_depth++] = scene;
    if (scene->on_enter != 0) scene->on_enter();
    return 1;
}

unsigned char gb_scene_push(const GB_Scene *scene) {
    if (scene == 0 || scene_depth >= GB_SCENE_STACK_CAPACITY) return 0;
    scene_stack[scene_depth++] = scene;
    if (scene->on_enter != 0) scene->on_enter();
    return 1;
}

unsigned char gb_scene_pop(void) {
    const GB_Scene *scene;
    if (scene_depth == 0) return 0;
    scene = scene_stack[--scene_depth];
    if (scene->on_exit != 0) scene->on_exit();
    return 1;
}

void gb_scene_update(void) {
    const GB_Scene *scene = gb_scene_current();
    if (scene != 0 && scene->on_update != 0) scene->on_update();
}

void gb_scene_render(void) {
    const GB_Scene *scene = gb_scene_current();
    if (scene != 0 && scene->on_render != 0) scene->on_render();
}

void gb_scene_reset(void) {
    while (scene_depth != 0) gb_scene_pop();
}

unsigned char gb_scene_count(void) { return scene_depth; }

const GB_Scene *gb_scene_current(void) {
    return scene_depth == 0 ? 0 : scene_stack[scene_depth - 1];
}
