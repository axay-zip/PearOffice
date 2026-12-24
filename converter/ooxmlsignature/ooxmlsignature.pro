# Stands in for ONLYOFFICE's ooxmlsignature library, which needs OpenSSL.
QT -= core gui
TARGET = ooxmlsignature
TEMPLATE = lib
CONFIG += shared plugin

CORE_ROOT_DIR = $$(CORE_ROOT_DIR)
PWD_ROOT_DIR = $$(CONVERTER_OBJECTS_DIR)/ooxmlsignature
include($$CORE_ROOT_DIR/Common/base.pri)

DEFINES += COMMON_OPENSSL_BUILDING
INCLUDEPATH +=$$CORE_ROOT_DIR/DesktopEditor/xmlsec/src/include
SOURCES += $$PWD/ooxmlsignature.cpp
