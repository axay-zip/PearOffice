// The converter links to this interface, but only uses it to sign files with a key.
// No key is ever loaded here, so signing reports a failure instead.
#include "CertificateCommon.h"
#include "OOXMLSigner.h"

namespace NSCertificate
{
	ICertificate* FromFiles(const std::wstring&, const std::string&, const std::wstring&, const std::string&)
	{
		return nullptr;
	}
}

ICertificate::~ICertificate() {}

COOXMLSigner::COOXMLSigner(const std::wstring&, ICertificate*) : m_internal(nullptr) {}
COOXMLSigner::~COOXMLSigner() {}
int COOXMLSigner::Sign() { return 1; }
