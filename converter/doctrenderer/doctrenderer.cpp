// The converter links to this interface, but only uses it for conversions that run the
// editor's JavaScript, such as DOCX to PDF. Those conversions fail here instead.
#include "doctrenderer.h"
#include "docbuilder.h"

namespace NSDoctRenderer
{
	class CDoctRenderer_Private {};

	CDoctrenderer::CDoctrenderer(const std::wstring&) : m_pInternal(nullptr) {}
	CDoctrenderer::~CDoctrenderer() {}

	void CDoctrenderer::LoadConfig(const std::wstring&, const std::wstring&) {}

	bool CDoctrenderer::Execute(const std::wstring&, std::wstring& error)
	{
		error = L"This converter was built without JavaScript support.";
		return false;
	}

	std::vector<std::wstring> CDoctrenderer::GetImagesInChanges() { return {}; }
	void CDoctrenderer::CreateCache(const std::wstring&, const std::wstring&) {}
	void CDoctrenderer::CreateSnapshots() {}
	void CDoctrenderer::SetAdditionalParam(const AdditionalParamType&, void*) {}

	void CDocBuilder::Initialize(const wchar_t*) {}
	void CDocBuilder::Dispose() {}
}
