TARGET = PolypoidGTA
OBJS = Main.o

INCDIR =
CFLAGS = -O2 -G0 -Wall -Wextra -fomit-frame-pointer
CXXFLAGS = $(CFLAGS) -fno-exceptions -fno-rtti
ASFLAGS = $(CFLAGS)

LIBDIR =
LIBS = -lpspgum -lpspgu -lpspctrl -lpspdebug -lpspdisplay -lpspge -lpspvfpu -lm

LDFLAGS =

EXTRA_TARGETS = EBOOT.PBP
PSP_EBOOT_TITLE = Polypoid GTA

PSPSDK = $(shell psp-config --pspsdk-path)
include $(PSPSDK)/lib/build.mak
