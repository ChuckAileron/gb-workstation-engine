#include <gbfw/gb_collision.h>

unsigned char gb_collision_aabb(const GB_Rect *a, const GB_Rect *b) {
    if (a == 0 || b == 0 || a->width == 0 || a->height == 0 || b->width == 0 || b->height == 0) return 0;
    return (unsigned char)(a->x < b->x + b->width &&
        a->x + a->width > b->x && a->y < b->y + b->height &&
        a->y + a->height > b->y);
}
