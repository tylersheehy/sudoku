#pragma once
#include "access.hpp"
namespace httplib {
class Server;
}
namespace online {
void routes(httplib::Server& server, const Config& config);
bool listen(const Config& config, const std::string& host, int port);
}  // namespace online
