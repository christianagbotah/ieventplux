#!/usr/bin/env ruby
# Run after Expo iOS prebuild, before building. Refuses non-iEventPlux projects.
require 'xcodeproj'
require 'fileutils'
require 'pathname'
abort 'Explicit QA opt-in required' unless ENV['IEVENTPLUX_IOS_REPLAYKIT_BUILD'] == 'yes'
root = Pathname.new(__dir__).join('..','ios').expand_path
projects = Dir[root.join('*.xcodeproj').to_s]
abort 'Expected exactly one generated Expo project' unless projects.length == 1
project = Xcodeproj::Project.open(projects.first)
app = project.targets.find { |t| t.product_type == 'com.apple.product-type.application' }
abort 'Expected iEventPlux target' unless app && app.build_configurations.all? { |c| c.build_settings['PRODUCT_BUNDLE_IDENTIFIER'] == 'com.lightworld.ieventplux' }
name = 'BroadcastExtension'
bundle = 'com.lightworld.ieventplux.BroadcastExtension'
group_id = 'group.com.lightworld.ieventplux'
source = Pathname.new(__dir__).join('replaykit')
folder = root.join(name)
FileUtils.mkdir_p(folder)
%w[Atomic.swift DarwinNotificationCenter.swift SampleHandler.swift SampleUploader.swift SocketConnection.swift Info.plist BroadcastExtension.entitlements].each { |f| FileUtils.cp(source.join(f), folder.join(f)) }
# Match extension version to the main app, using inherited build settings.
plist = Xcodeproj::Plist.read_from_path(folder.join('Info.plist').to_s)
plist['CFBundleShortVersionString'] = '$(MARKETING_VERSION)'
plist['CFBundleVersion'] = '$(CURRENT_PROJECT_VERSION)'
Xcodeproj::Plist.write_to_path(plist, folder.join('Info.plist').to_s)
minimum = app.build_configurations.first.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] || '15.1'
extension = project.targets.find { |t| t.name == name } || project.new_target(:app_extension, name, :ios, minimum)
abort 'Conflicting extension target' unless extension.product_type == 'com.apple.product-type.app-extension'
extension.product_name = name
extension.product_reference.path = "#{name}.appex"
group = project.main_group.find_subpath(name, true)
group.set_path(name)
%w[Atomic.swift DarwinNotificationCenter.swift SampleHandler.swift SampleUploader.swift SocketConnection.swift].each do |file|
  ref = group.files.find { |f| f.path == file } || group.new_file(file)
  extension.source_build_phase.add_file_reference(ref) unless extension.source_build_phase.files_references.include?(ref)
end
extension.build_configurations.each do |c|
  main = app.build_configurations.find { |a| a.name == c.name } || app.build_configurations.first
  c.build_settings.merge!('PRODUCT_BUNDLE_IDENTIFIER'=>bundle,'PRODUCT_NAME'=>name,'EXECUTABLE_NAME'=>name,'INFOPLIST_FILE'=>"#{name}/Info.plist",'CODE_SIGN_ENTITLEMENTS'=>"#{name}/BroadcastExtension.entitlements",'GENERATE_INFOPLIST_FILE'=>'NO','SWIFT_VERSION'=>'5.0','APPLICATION_EXTENSION_API_ONLY'=>'YES','SKIP_INSTALL'=>'YES','TARGETED_DEVICE_FAMILY'=>'1,2','MARKETING_VERSION'=>main.build_settings['MARKETING_VERSION'] || '0.1.0','CURRENT_PROJECT_VERSION'=>main.build_settings['CURRENT_PROJECT_VERSION'] || '1','LD_RUNPATH_SEARCH_PATHS'=>'$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks')
end
app.build_configurations.each do |c|
  settings = c.build_settings
  plist_path = settings.fetch('INFOPLIST_FILE').sub('$(SRCROOT)/','')
  ent_path = settings['CODE_SIGN_ENTITLEMENTS'] || "#{app.name}/#{app.name}.entitlements"
  ent_path = ent_path.sub('$(SRCROOT)/','')
  abort 'Unsafe generated path' if [plist_path,ent_path].any? { |v| v.include?('$(') || Pathname.new(v).absolute? || v.split('/').include?('..') }
  main_plist = root.join(plist_path)
  main_ent = root.join(ent_path)
  data = Xcodeproj::Plist.read_from_path(main_plist.to_s)
  data['RTCAppGroupIdentifier'] = group_id
  data['RTCScreenSharingExtension'] = bundle
  Xcodeproj::Plist.write_to_path(data, main_plist.to_s)
  ent = main_ent.exist? ? Xcodeproj::Plist.read_from_path(main_ent.to_s) : {}
  ent['com.apple.security.application-groups'] = (Array(ent['com.apple.security.application-groups']) + [group_id]).uniq
  FileUtils.mkdir_p(main_ent.dirname)
  Xcodeproj::Plist.write_to_path(ent, main_ent.to_s)
  settings['CODE_SIGN_ENTITLEMENTS'] = ent_path
end
app.add_dependency(extension) unless app.dependencies.any? { |d| d.target == extension }
phase = app.copy_files_build_phases.find { |p| p.name == 'Embed App Extensions' } || app.new_copy_files_build_phase('Embed App Extensions')
phase.dst_subfolder_spec = '13'
phase.dst_path = ''
if !phase.files_references.include?(extension.product_reference)
  build_file = phase.add_file_reference(extension.product_reference)
  build_file.settings = {'ATTRIBUTES'=>['RemoveHeadersOnCopy']}
end
project.save
puts 'REPLAYKIT_TARGET_CONFIGURED'
