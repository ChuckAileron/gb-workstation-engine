#include <gbfw/gb_input.h>

static unsigned char current_state;
static unsigned char previous_state;

void gb_input_update(void) { previous_state = current_state; }
void gb_input_set_state(unsigned char button, unsigned char down) {
    unsigned char mask;
    if (button >= GB_BUTTON_COUNT) return;
    mask = (unsigned char)(1u << button);
    if (down) current_state |= mask;
    else current_state &= (unsigned char)~mask;
}
unsigned char gb_input_pressed(GB_Button button) {
    unsigned char mask;
    if (button >= GB_BUTTON_COUNT) return 0;
    mask = (unsigned char)(1u << button);
    return (unsigned char)((current_state & mask) && !(previous_state & mask));
}
unsigned char gb_input_released(GB_Button button) {
    unsigned char mask;
    if (button >= GB_BUTTON_COUNT) return 0;
    mask = (unsigned char)(1u << button);
    return (unsigned char)(!(current_state & mask) && (previous_state & mask));
}
unsigned char gb_input_held(GB_Button button) {
    if (button >= GB_BUTTON_COUNT) return 0;
    return (unsigned char)((current_state >> button) & 1u);
}
