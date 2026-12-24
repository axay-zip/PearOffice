# Stands in for ONLYOFFICE's doctrenderer library, which needs the V8 JavaScript engine.
QT -= core gui
TARGET = doctrenderer
TEMPLATE = lib
CONFIG += shared plugin

CORE_ROOT_DIR = $$(CORE_ROOT_DIR)
PWD_ROOT_DIR = $$(CONVERTER_OBJECTS_DIR)/doctrenderer
include($$CORE_ROOT_DIR/Common/base.pri)

DEFINES += DOCTRENDERER_USE_DYNAMIC_LIBRARY_BUILDING
INCLUDEPATH += $$CORE_ROOT_DIR/DesktopEditor/doctrenderer
SOURCES += $$PWD/doctrenderer.cpp
